import { CircleAlert, ImagePlus, RefreshCw, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import Cropper, { type Area, type Point } from "react-easy-crop";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const OUTPUT_SIZE = 320;

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("图片无法读取，请换一张图片。"));
    image.src = source;
  });
}

async function cropToDataUrl(source: string, area: Area) {
  const image = await loadImage(source);
  const canvas = document.createElement("canvas");
  canvas.width = OUTPUT_SIZE;
  canvas.height = OUTPUT_SIZE;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("当前浏览器无法处理图片裁剪。");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, area.x, area.y, area.width, area.height, 0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
  return canvas.toDataURL("image/webp", 0.88);
}

export function AvatarCropDialog({
  open,
  onClose,
  onSave,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (dataUrl: string) => void | Promise<void>;
}) {
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const [error, setError] = useState("");
  const [processing, setProcessing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setImageSrc(null);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setCroppedAreaPixels(null);
    setError("");
    setProcessing(false);
  }, [open]);

  function pickFile() {
    inputRef.current?.click();
  }

  function handleFile(file: File | undefined) {
    if (!file) return;
    setError("");
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError("仅支持 JPG、PNG 或 WebP 图片。");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError("图片不能超过 5 MB，请先压缩后再试。");
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => setError("无法读取这张图片，请重新选择。");
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        setError("无法读取这张图片，请重新选择。");
        return;
      }
      const source = reader.result;
      const image = new Image();
      image.onload = () => {
        if (image.naturalWidth > 6000 || image.naturalHeight > 6000) {
          setError("图片尺寸过大，宽高均需不超过 6000 像素。");
          return;
        }
        setImageSrc(source);
        setCrop({ x: 0, y: 0 });
        setZoom(1);
        setCroppedAreaPixels(null);
      };
      image.onerror = () => setError("这张图片可能已损坏，请换一张试试。");
      image.src = source;
    };
    reader.readAsDataURL(file);
  }

  async function handleSave() {
    if (!imageSrc || !croppedAreaPixels) return;
    setProcessing(true);
    setError("");
    try {
      const result = await cropToDataUrl(imageSrc, croppedAreaPixels);
      await onSave(result);
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "头像裁剪失败，请重试。");
    } finally {
      setProcessing(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="更换头像"
      description="选择 JPG、PNG 或 WebP 图片并裁剪。保存时图片会在服务端再次校验、重编码并存入你的账户。"
      size="lg"
      footer={
        imageSrc ? (
          <>
            <Button variant="ghost" size="sm" onClick={pickFile} disabled={processing}>
              <Upload className="size-3.5" aria-hidden="true" />
              换一张
            </Button>
            <span className="mr-auto" />
            <Button variant="secondary" size="sm" onClick={onClose} disabled={processing}>
              取消
            </Button>
            <Button variant="primary" size="sm" onClick={handleSave} disabled={!croppedAreaPixels || processing}>
              {processing ? "正在保存头像…" : "保存头像"}
            </Button>
          </>
        ) : (
          <>
            <span className="mr-auto hidden text-[0.7rem] text-muted sm:block">仅你自己可以查看</span>
            <Button variant="secondary" size="sm" onClick={onClose}>
              取消
            </Button>
            <Button variant="primary" size="sm" onClick={pickFile}>
              <ImagePlus className="size-3.5" aria-hidden="true" />
              选择图片
            </Button>
          </>
        )
      }
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={(event) => {
          handleFile(event.target.files?.[0]);
          event.target.value = "";
        }}
        aria-label="选择头像图片文件"
      />

      {imageSrc ? (
        <div className="px-5 py-5 sm:px-6">
          <div className="relative h-72 overflow-hidden rounded-[16px] bg-rail sm:h-80">
            <Cropper
              image={imageSrc}
              crop={crop}
              zoom={zoom}
              aspect={1}
              showGrid
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={(_croppedArea, areaPixels) => setCroppedAreaPixels(areaPixels)}
              style={{
                containerStyle: { background: "#10271f" },
                cropAreaStyle: { border: "2px solid #f6f2e8", borderRadius: "30%" },
              }}
            />
          </div>
          <div className="mt-4 flex items-center gap-4">
            <label htmlFor="avatar-zoom" className="flex shrink-0 items-center gap-2 text-[0.76rem] font-medium text-ink-soft">
              <RefreshCw className="size-3.5 text-muted" aria-hidden="true" />
              缩放
            </label>
            <input
              id="avatar-zoom"
              type="range"
              min="1"
              max="3"
              step="0.01"
              value={zoom}
              onChange={(event) => setZoom(Number(event.target.value))}
              className="h-1.5 w-full cursor-pointer accent-[var(--accent)]"
            />
            <span className="w-10 text-right font-mono text-[0.68rem] text-muted">{Math.round(zoom * 100)}%</span>
          </div>
        </div>
      ) : (
        <div className="px-5 py-6 sm:px-6">
          <button
            type="button"
            onClick={pickFile}
            className="flex min-h-60 w-full flex-col items-center justify-center gap-3 rounded-[18px] border border-dashed border-line-strong bg-paper px-5 text-center transition hover:border-accent hover:bg-clay-wash/50"
          >
            <span className="grid size-14 place-items-center rounded-[20px] border border-line bg-surface text-ink-soft">
              <ImagePlus className="size-6" strokeWidth={1.5} aria-hidden="true" />
            </span>
            <span className="text-[0.9rem] font-semibold text-ink">选择一张头像图片</span>
            <span className="text-[0.74rem] leading-6 text-muted">支持 JPG、PNG、WebP，文件不超过 5 MB。选好后可以拖动和缩放，裁成正方形。</span>
          </button>
        </div>
      )}

      {error ? (
        <div role="alert" className="mx-5 mb-5 flex items-start gap-2.5 rounded-[11px] border border-clay/25 bg-clay-wash px-4 py-3 text-[0.76rem] leading-6 text-clay sm:mx-6">
          <CircleAlert className="mt-1 size-4 shrink-0" aria-hidden="true" />
          {error}
        </div>
      ) : null}

      <p className="border-t border-line px-5 py-3.5 text-[0.69rem] leading-6 text-muted sm:px-6">
        上传时会校验真实文件格式、限制尺寸，重新编码为 WebP 并移除 EXIF；原始文件不会进入公开目录，文件只通过鉴权接口提供给你本人。
      </p>
    </Modal>
  );
}
