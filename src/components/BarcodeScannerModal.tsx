import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Camera, Keyboard, Loader2, X } from 'lucide-react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (barcode: string) => void;
}

export function BarcodeScannerModal({ open, onClose, onDetected }: BarcodeScannerModalProps) {
  const rawId = useId().replace(/:/g, '');
  const containerId = `barcode-reader-${rawId}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const detectedRef = useRef(false);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    if (!open) return;

    detectedRef.current = false;
    setCameraError(null);
    setStarting(true);
    setManualCode('');

    let cancelled = false;
    const scanner = new Html5Qrcode(containerId, {
      formatsToSupport: [
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.UPC_E,
        Html5QrcodeSupportedFormats.CODE_128,
      ],
      verbose: false,
    });
    scannerRef.current = scanner;

    const startCamera = async () => {
      try {
        await scanner.start(
          { facingMode: 'environment' },
          {
            fps: 10,
            qrbox: { width: 260, height: 140 },
            aspectRatio: 1.333,
          },
          (decodedText) => {
            if (detectedRef.current || cancelled) return;
            detectedRef.current = true;
            const clean = decodedText.trim();
            void scanner
              .stop()
              .catch(() => undefined)
              .finally(() => {
                onDetected(clean);
              });
          },
          () => {
            // Frame had no barcode; ignore
          }
        );
        if (!cancelled) setStarting(false);
      } catch (err) {
        if (cancelled) return;
        setStarting(false);
        const msg = err instanceof Error ? err.message : '';
        if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('notallowed')) {
          setCameraError('Pristup kameri je odbijen. Dozvoli kameru u Safari podešavanjima ili unesi barkod ručno ispod.');
        } else {
          setCameraError('Kamera nije dostupna na ovom uređaju (zahteva HTTPS). Možeš uneti barkod ručno ispod.');
        }
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      const active = scannerRef.current;
      scannerRef.current = null;
      if (active) {
        void active
          .stop()
          .catch(() => undefined)
          .finally(() => {
            try {
              active.clear();
            } catch {
              // ignore cleanup errors
            }
          });
      }
    };
  }, [open, containerId, onDetected]);

  if (!open) return null;

  const handleManualSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = manualCode.trim();
    if (!clean) return;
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
              <p className="text-xs text-slate-400">Uperi kameru u EAN/UPC barkod na pakovanju</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white"
            aria-label="Zatvori skener"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Camera viewport */}
        <div className="relative overflow-hidden rounded-2xl bg-slate-950 border border-slate-800 min-h-[220px] flex items-center justify-center">
          <div id={containerId} className="w-full" />
          {starting && !cameraError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/80 text-slate-300 text-xs">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
              Pokretanje kamere...
            </div>
          )}
          {cameraError && (
            <div className="p-5 text-center text-xs text-amber-300 leading-relaxed">{cameraError}</div>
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
