import Accelerate
import AudioToolbox
import CoreAudio
import Darwin
import Dispatch
import Foundation
import os

let fftSize = 2048
let ringSize = 8192

var bandCount = 24
var fps = 30

func out(_ s: String) {
  var bytes = Array((s + "\n").utf8)
  var off = 0
  while off < bytes.count {
    let n = bytes.withUnsafeMutableBufferPointer { write(1, $0.baseAddress! + off, $0.count - off) }
    if n <= 0 {
      if n < 0 && errno == EINTR { continue }
      shutdown(0)
    }
    off += n
  }
}

var tapID = AudioObjectID(kAudioObjectUnknown)
var deviceID = AudioObjectID(kAudioObjectUnknown)
var ioProc: AudioDeviceIOProcID?

func shutdown(_ code: Int32) -> Never {
  if let p = ioProc {
    AudioDeviceStop(deviceID, p)
    AudioDeviceDestroyIOProcID(deviceID, p)
  }
  if deviceID != kAudioObjectUnknown { AudioHardwareDestroyAggregateDevice(deviceID) }
  if tapID != kAudioObjectUnknown { AudioHardwareDestroyProcessTap(tapID) }
  exit(code)
}

func fail(_ msg: String) -> Never {
  out("E " + msg)
  shutdown(1)
}

func parseArgs() {
  var args = Array(CommandLine.arguments.dropFirst())
  while !args.isEmpty {
    let a = args.removeFirst()
    if a == "--watch-stdin" { continue }
    guard a == "--bands" || a == "--fps", let v = args.first, let n = Int(v) else {
      fail("bad argument: \(a)")
    }
    args.removeFirst()
    if a == "--bands" {
      guard (4...64).contains(n) else { fail("--bands must be 4..64") }
      bandCount = n
    } else {
      guard (10...60).contains(n) else { fail("--fps must be 10..60") }
      fps = n
    }
  }
}

var lock = os_unfair_lock()
var ring = [Float](repeating: 0, count: ringSize)
var writePos = 0
var callbacks = 0

func push(_ list: UnsafePointer<AudioBufferList>) {
  let abl = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: list))
  guard let first = abl.first, first.mData != nil else { return }
  let interleaved = abl.count == 1
  let ch = interleaved ? max(Int(first.mNumberChannels), 1) : abl.count
  let frames = Int(first.mDataByteSize) / (MemoryLayout<Float>.size * (interleaved ? ch : 1))
  os_unfair_lock_lock(&lock)
  callbacks += 1
  for i in 0..<frames {
    var s: Float = 0
    if interleaved {
      let p = first.mData!.assumingMemoryBound(to: Float.self)
      for c in 0..<ch { s += p[i * ch + c] }
    } else {
      for b in abl { s += b.mData!.assumingMemoryBound(to: Float.self)[i] }
    }
    ring[writePos] = s / Float(ch)
    writePos = (writePos + 1) % ringSize
  }
  os_unfair_lock_unlock(&lock)
}

func tapFormat(_ obj: AudioObjectID, _ value: inout AudioStreamBasicDescription) -> OSStatus {
  var addr = AudioObjectPropertyAddress(
    mSelector: kAudioTapPropertyFormat, mScope: kAudioObjectPropertyScopeGlobal, mElement: kAudioObjectPropertyElementMain)
  var size = UInt32(MemoryLayout<AudioStreamBasicDescription>.size)
  return AudioObjectGetPropertyData(obj, &addr, 0, nil, &size, &value)
}

func startTap() -> Double {
  guard #available(macOS 14.2, *) else { fail("macOS 14.2+ required") }
  let desc = CATapDescription(stereoGlobalTapButExcludeProcesses: [])
  desc.name = "lumen-pulse"
  desc.isPrivate = true
  desc.muteBehavior = .unmuted
  var st = AudioHardwareCreateProcessTap(desc, &tapID)
  if st != noErr {
    tapID = AudioObjectID(kAudioObjectUnknown)
    fail("permission denied or tap failed (OSStatus \(st)); allow System Audio Recording for this terminal")
  }
  let agg: [String: Any] = [
    kAudioAggregateDeviceNameKey: "lumen-pulse-agg",
    kAudioAggregateDeviceUIDKey: UUID().uuidString,
    kAudioAggregateDeviceIsPrivateKey: true,
    kAudioAggregateDeviceIsStackedKey: false,
    kAudioAggregateDeviceTapAutoStartKey: true,
    kAudioAggregateDeviceSubDeviceListKey: [] as CFArray,
    kAudioAggregateDeviceTapListKey: [
      [
        kAudioSubTapUIDKey: desc.uuid.uuidString,
        kAudioSubTapDriftCompensationKey: true,
      ]
    ],
  ]
  st = AudioHardwareCreateAggregateDevice(agg as CFDictionary, &deviceID)
  if st != noErr {
    deviceID = AudioObjectID(kAudioObjectUnknown)
    fail("aggregate device failed (OSStatus \(st))")
  }
  var fmt = AudioStreamBasicDescription()
  var rate = 48000.0
  if tapFormat(tapID, &fmt) == noErr, fmt.mSampleRate > 0 { rate = fmt.mSampleRate }
  if fmt.mFormatFlags & kAudioFormatFlagIsFloat == 0 && fmt.mBitsPerChannel != 0 && fmt.mBitsPerChannel != 32 {
    fail("unsupported tap format")
  }
  st = AudioDeviceCreateIOProcID(
    deviceID,
    { _, _, input, _, _, _, _ -> OSStatus in
      push(input)
      return noErr
    }, nil, &ioProc)
  if st != noErr { fail("io proc failed (OSStatus \(st))") }
  st = AudioDeviceStart(deviceID, ioProc)
  if st != noErr { fail("device start failed (OSStatus \(st))") }
  return rate
}

parseArgs()
signal(SIGPIPE, SIG_IGN)
signal(SIGTERM, SIG_IGN)
signal(SIGINT, SIG_IGN)
let sampleRate = startTap()

var sources: [DispatchSourceProtocol] = []
for sig in [SIGTERM, SIGINT, SIGPIPE, SIGHUP] {
  signal(sig, SIG_IGN)
  let s = DispatchSource.makeSignalSource(signal: sig, queue: .main)
  s.setEventHandler { shutdown(0) }
  s.resume()
  sources.append(s)
}
let parentPid = getppid()
let orphanCheck = DispatchSource.makeTimerSource(queue: .main)
orphanCheck.schedule(deadline: .now() + 1, repeating: 1)
orphanCheck.setEventHandler { if getppid() != parentPid { shutdown(0) } }
orphanCheck.resume()
var stdinSrc: DispatchSourceRead?
if CommandLine.arguments.contains("--watch-stdin") {
  let src = DispatchSource.makeReadSource(fileDescriptor: 0, queue: .main)
  src.setEventHandler {
    var buf = [UInt8](repeating: 0, count: 256)
    if read(0, &buf, 256) <= 0 { shutdown(0) }
  }
  src.resume()
  stdinSrc = src
}

let log2n = vDSP_Length(11)
let fft = vDSP_create_fftsetup(log2n, FFTRadix(kFFTRadix2))!
var window = [Float](repeating: 0, count: fftSize)
vDSP_hann_window(&window, vDSP_Length(fftSize), Int32(vDSP_HANN_NORM))
var frame = [Float](repeating: 0, count: fftSize)
var re = [Float](repeating: 0, count: fftSize / 2)
var im = [Float](repeating: 0, count: fftSize / 2)
var mags = [Float](repeating: 0, count: fftSize / 2)

let hiHz = min(16000.0, sampleRate / 2 * 0.95)
let binHz = sampleRate / Double(fftSize)
var ranges: [(Int, Int)] = []
var tilt: [Float] = []
for b in 0..<bandCount {
  let lo = 40.0 * pow(hiHz / 40.0, Double(b) / Double(bandCount))
  let hi = 40.0 * pow(hiHz / 40.0, Double(b + 1) / Double(bandCount))
  let l = max(1, min(fftSize / 2 - 1, Int(lo / binHz)))
  let h = max(l + 1, min(fftSize / 2, Int((hi / binHz).rounded(.up))))
  ranges.append((l, h))
  tilt.append(Float(1.5 * log2(sqrt(lo * hi) / 40.0)))
}

var levels = [Float](repeating: 0, count: bandCount)
var peakDb: Float = -45
let dbRange: Float = 50
var ticks = 0

func tick() {
  ticks += 1
  os_unfair_lock_lock(&lock)
  let end = writePos
  let cb = callbacks
  for i in 0..<fftSize { frame[i] = ring[(end - fftSize + i + ringSize * 2) % ringSize] }
  os_unfair_lock_unlock(&lock)
  if cb == 0 && ticks > fps * 3 { fail("permission: no audio callbacks (grant System Audio Recording)") }

  vDSP_vmul(frame, 1, window, 1, &frame, 1, vDSP_Length(fftSize))
  re.withUnsafeMutableBufferPointer { rp in
    im.withUnsafeMutableBufferPointer { ip in
      var split = DSPSplitComplex(realp: rp.baseAddress!, imagp: ip.baseAddress!)
      frame.withUnsafeBufferPointer { fp in
        fp.baseAddress!.withMemoryRebound(to: DSPComplex.self, capacity: fftSize / 2) {
          vDSP_ctoz($0, 2, &split, 1, vDSP_Length(fftSize / 2))
        }
      }
      vDSP_fft_zrip(fft, &split, 1, log2n, FFTDirection(FFT_FORWARD))
      vDSP_zvabs(&split, 1, &mags, 1, vDSP_Length(fftSize / 2))
    }
  }
  var scale = 1.0 / Float(fftSize)
  vDSP_vsmul(mags, 1, &scale, &mags, 1, vDSP_Length(fftSize / 2))

  var dbs = [Float](repeating: -120, count: bandCount)
  var frameMax: Float = -120
  for b in 0..<bandCount {
    var sum: Float = 0
    let (l, h) = ranges[b]
    for k in l..<h { sum += mags[k] * mags[k] }
    let db = 10 * log10(sum / Float(h - l) + 1e-12) + tilt[b]
    dbs[b] = db
    frameMax = max(frameMax, db)
  }
  peakDb = max(-45, max(frameMax, peakDb - 0.15))
  var line = "L "
  for b in 0..<bandCount {
    let target = max(0, min(1, (dbs[b] - (peakDb - dbRange)) / dbRange))
    let a: Float = target > levels[b] ? 0.65 : 0.18
    levels[b] += (target - levels[b]) * a
    if b > 0 { line += "," }
    line += String(format: "%.2f", levels[b])
  }
  out(line)
}

out("R \(Int(sampleRate)) \(bandCount)")
let timer = DispatchSource.makeTimerSource(queue: .main)
timer.schedule(deadline: .now() + .milliseconds(100), repeating: .microseconds(1_000_000 / fps), leeway: .milliseconds(2))
timer.setEventHandler(handler: tick)
timer.resume()
dispatchMain()
