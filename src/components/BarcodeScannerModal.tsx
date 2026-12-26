import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  Flashlight,
  FlashlightOff,
  ImagePlus,
  Keyboard,
  Loader2,
  X,
} from 'lucide-react';
import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  GlobalHistogramBinarizer,
  HTMLCanvasElementLuminanceSource,
  HybridBinarizer,
  MultiFormatReader,
} from '@zxing/library';

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (barcode: string) => void;
}

function createBarcodeReader(): MultiFormatReader {
  const reader = new MultiFormatReader();
  const hints = new Map();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.UPC_A,
    BarcodeFormat.UPC_E,
    BarcodeFormat.CODE_128,
    BarcodeFormat.CODE_39,
    BarcodeFormat.ITF,
  ]);
  hints.set(DecodeHintType.TRY_HARDER, true);
  reader.setHints(hints);
  return reader;
}

function decodeCanvas(reader: MultiFormatReader, canvas: HTMLCanvasElement): string | null {
  const source = new HTMLCanvasElementLuminanceSource(canvas);
  try {
    const res = reader.decode(new BinaryBitmap(new HybridBinarizer(source)));
    return res.getText().trim();
  } catch {
    // Fallback binarizer often works better on glossy 1D food barcodes
    try {
      const res = reader.decode(new BinaryBitmap(new GlobalHistogramBinarizer(source)));
      return res.getText().trim();
    } catch {
      return null;
    }
  }
}

async function getCameraStream(): Promise<MediaStream> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('UNSUPPORTED');
  }

  const attempts: MediaStreamConstraints[] = [
    {
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    },
    {
      video: { facingMode: 'environment' },
      audio: false,
    },
    {
      video: true,
      audio: false,
    },
  ];

  let lastErr: unknown;
  for (const constraints of attempts) {
    try {
      return await navigator.mediaDevices.getUserMedia(constraints);
    } catch (err) {
      lastErr = err;
      // Do not retry if user explicitly denied permission
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        throw err;
      }
    }
  }
  throw lastErr;
}

export function BarcodeScannerModal({ open, onClose, onDetected }: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectedRef = useRef(false);

  const [starting, setStarting] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [photoStatus, setPhotoStatus] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [manualCode, setManualCode] = useState('');

  const stopStream = () => {
    const s = streamRef.current;
    streamRef.current = null;
    if (s) {
      s.getTracks().forEach((t) => t.stop());
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  useEffect(() => {
    if (!open) return;

    detectedRef.current = false;
    setStarting(true);
    setCameraError(null);
    setPhotoStatus(null);
    setTorchSupported(false);
    setTorchOn(false);
    setManualCode('');

    let cancelled = false;
    let timerId: number | null = null;
    const reader = createBarcodeReader();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const scanLoop = () => {
      if (cancelled || detectedRef.current) return;
      const video = videoRef.current;

      if (video && ctx && video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
        const vw = video.videoWidth;
        const vh = video.videoHeight;

        // Crop central horizontal strip matching the visual reticle (faster + better focus on 1D barcodes)
        const cropW = Math.round(vw * 0.9);
        const cropH = Math.round(vh * 0.45);
        const cropX = Math.round((vw - cropW) / 2);
        const cropY = Math.round((vh - cropH) / 2);

        const scale = Math.min(1, 900 / cropW);
        canvas.width = Math.max(1, Math.round(cropW * scale));
        canvas.height = Math.max(1, Math.round(cropH * scale));
        ctx.drawImage(video, cropX, cropY, cropW, cropH, 0, 0, canvas.width, canvas.height);

        const code = decodeCanvas(reader, canvas);
        if (code) {
          detectedRef.current = true;
          try {
            navigator.vibrate?.(50);
          } catch {
            // ignore
          }
          stopStream();
          onDetected(code);
          return;
        }
      }

      timerId = window.setTimeout(scanLoop, 220);
    };

    const startCamera = async () => {
      try {
        const stream = await getCameraStream();
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const track = stream.getVideoTracks()[0];
        if (track && typeof track.getCapabilities === 'function') {
          const caps = track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
          if (caps.torch) setTorchSupported(true);
        }

        const video = videoRef.current;
        if (!video) return;

        // Critical iOS Safari / Standalone PWA attributes
        video.setAttribute('playsinline', 'true');
        video.setAttribute('webkit-playsinline', 'true');
        video.muted = true;
        video.autoplay = true;
        video.srcObject = stream;

        await video.play();

        if (!cancelled) {
          setStarting(false);
          timerId = window.setTimeout(scanLoop, 300);
        }
      } catch (err) {
        if (cancelled) return;
        setStarting(false);
        if (err instanceof DOMException && err.name === 'NotAllowedError') {
          setCameraError(
            'Pristup kameri je odbijen. Dozvoli kameru u Safari podešavanjima ili klikni "Uslikaj barkod" ispod.'
          );
        } else {
          setCameraError(
            'Uživo kamera nije mogla da se pokrene na ovom uređaju. Koristi dugme "Uslikaj barkod" ili unesi broj ručno.'
          );
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      stopStream();
    };
  }, [open, onDetected]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // Torch constraint unsupported on this device
    }
  };

  const handlePhotoCapture = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPhotoStatus('Čitam barkod sa slike...');
    const objectUrl = URL.createObjectURL(file);

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Ne mogu da učitam sliku'));
        el.src = objectUrl;
      });

      const reader = createBarcodeReader();
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Canvas nije dostupan');

      const maxDim = 1400;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));

      // Attempt 1: full image
      canvas.width = w;
      canvas.height = h;
      ctx.drawImage(img, 0, 0, w, h);
      let code = decodeCanvas(reader, canvas);

      // Attempt 2: center crop
      if (!code) {
        const cw = Math.round(w * 0.8);
        const ch = Math.round(h * 0.5);
        canvas.width = cw;
        canvas.height = ch;
        ctx.drawImage(
          img,
          Math.round(img.width * 0.1),
          Math.round(img.height * 0.25),
          Math.round(img.width * 0.8),
          Math.round(img.height * 0.5),
          0,
          0,
          cw,
          ch
        );
        code = decodeCanvas(reader, canvas);
      }

      // Attempt 3: rotated 90 degrees (for vertical barcodes)
      if (!code) {
        canvas.width = h;
        canvas.height = w;
        ctx.save();
        ctx.translate(h / 2, w / 2);
        ctx.rotate(Math.PI / 2);
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
        ctx.restore();
        code = decodeCanvas(reader, canvas);
      }

      if (code) {
        detectedRef.current = true;
        stopStream();
        onDetected(code);
      } else {
        setPhotoStatus(
          'Barkod nije prepoznat na slici. Pokušaj bliže uz dobro svetlo ili unesi broj ručno.'
        );
      }
    } catch {
      setPhotoStatus('Greška pri čitanju slike. Pokušaj ponovo ili unesi broj ručno.');
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  if (!open) return null;

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = manualCode.trim();
    if (!clean) return;
    stopStream();
    onDetected(clean);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 safe-bottom shadow-2xl">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-semibold text-base">Skeniraj barkod</h3>
              <p className="text-xs text-slate-400">Poravnaj barkod u zeleni okvir</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {torchSupported && (
              <button
                type="button"
                onClick={() => void toggleTorch()}
                className={`p-2 rounded-xl transition ${
                  torchOn
                    ? 'bg-amber-400/20 text-amber-300'
                    : 'bg-slate-800 text-slate-300 hover:text-white'
                }`}
                aria-label="Uključi/isključi blic"
              >
                {torchOn ? <FlashlightOff className="w-5 h-5" /> : <Flashlight className="w-5 h-5" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                stopStream();
                onClose();
              }}
              className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white"
              aria-label="Zatvori skener"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Native iOS-safe camera viewport */}
        <div className="relative overflow-hidden rounded-2xl bg-slate-950 border border-slate-800 aspect-[4/3] w-full flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`w-full h-full object-cover ${cameraError ? 'hidden' : 'block'}`}
          />

          {/* Scan guide overlay */}
          {!starting && !cameraError && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-[82%] h-[42%] rounded-2xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.45)] flex items-center justify-center">
                <div className="w-[90%] h-0.5 bg-emerald-400/80 animate-pulse" />
              </div>
            </div>
          )}

          {starting && !cameraError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/80 text-slate-300 text-xs">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
              Pokretanje zadnje kamere...
            </div>
          )}

          {cameraError && (
            <div className="p-5 text-center text-xs text-amber-300 leading-relaxed">
              {cameraError}
            </div>
          )}
        </div>

        {/* Native iPhone Camera Photo fallback */}
        <div className="space-y-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => void handlePhotoCapture(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full py-2.5 px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold flex items-center justify-center gap-2 transition"
          >
            <ImagePlus className="w-4 h-4 text-emerald-400" />
            Uslikaj barkod (ako kamera ne fokusira)
          </button>
          {photoStatus && (
            <p className="text-xs text-center text-cyan-300 px-1">{photoStatus}</p>
          )}
        </div>

        {/* Manual barcode fallback */}
        <form onSubmit={handleManualSubmit} className="space-y-2">
          <label className="text-xs text-slate-400 flex items-center gap-1.5 pl-1">
            <Keyboard className="w-3.5 h-3.5" /> Ili unesi broj barkoda ručno
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="numeric"
              value={manualCode}
              onChange={(e) => setManualCode(e.target.value)}
              placeholder="npr. 8600102030405"
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition"
            >
              Traži
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
