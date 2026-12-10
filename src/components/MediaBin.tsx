import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import { Check, ChevronLeft, ChevronRight, Image as ImageIcon, Plus, Trash2 } from 'lucide-react';
import type { SourceImage } from '../types';

interface MediaBinProps {
  images: SourceImage[];
  onUploadFiles: (files: FileList) => void;
  onToggleSelect: (id: string) => void;
  onReorderImage: (id: string, direction: 'left' | 'right') => void;
  onRemoveImage: (id: string) => void;
}

export function MediaBin({
  images,
  onUploadFiles,
  onToggleSelect,
  onReorderImage,
  onRemoveImage,
}: MediaBinProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({});

  const selectedCount = images.filter((img) => img.selected).length;

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files.length > 0) {
      onUploadFiles(event.target.files);
      event.target.value = '';
    }
  };

  return (
    <section aria-label="Source images" className="pt-3.5 shrink-0">
      <div className="flex items-center justify-between gap-4 mb-2.5">
        <div className="flex items-center gap-2 text-xs text-[#8E8E9B] min-w-0">
          <span className="font-medium text-[#D4D4DC] whitespace-nowrap">Source Filmstrip</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums whitespace-nowrap">
            {selectedCount} of {images.length} selected
          </span>
          <span className="hidden sm:inline" aria-hidden="true">
            ·
          </span>
          <span className="hidden sm:inline truncate">
            Click frames to sequence up to 6 images
          </span>
        </div>

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#18181E] hover:bg-[#23232C] border border-[#2A2A34] text-xs font-medium text-[#F4F4F6] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 text-[#F2B705]" aria-hidden="true" />
          <span>Upload Photo</span>
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          onChange={handleFileChange}
          className="hidden"
        />
      </div>

      <div className="flex items-center gap-3 overflow-x-auto pb-1">
        {images.map((img, index) => {
          const isBroken = Boolean(brokenIds[img.id]);
          const frameNum = String(index + 1).padStart(2, '0');
          return (
            <div
              key={img.id}
              className={`group relative shrink-0 w-36 rounded-lg overflow-hidden border transition-colors ${
                img.selected
                  ? 'border-[#F2B705] bg-[#16161C]'
                  : 'border-[#25252E] bg-[#121216] hover:border-[#3A3A46]'
              }`}
            >
              <button
                type="button"
                onClick={() => onToggleSelect(img.id)}
                className="block w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F2B705]"
              >
                <div className="relative h-20 w-full bg-[#09090C] overflow-hidden">
                  {isBroken ? (
                    <div className="w-full h-full flex flex-col items-center justify-center text-[#636370] p-2">
                      <ImageIcon className="w-5 h-5 mb-1" aria-hidden="true" />
                      <span className="text-[11px] truncate max-w-full">{img.name}</span>
                    </div>
                  ) : (
                    <img
                      src={img.url}
                      alt={img.name}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={() => setBrokenIds((prev) => ({ ...prev, [img.id]: true }))}
                      className="w-full h-full object-cover"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent" />
                  <span className="absolute left-2 bottom-1.5 text-[11px] font-mono tabular-nums text-[#E4E4EC]">
                    {frameNum}
                  </span>
                  {img.selected && (
                    <span
                      className="absolute right-2 top-2 w-5 h-5 rounded-full bg-[#F2B705] text-[#0A0A0C] flex items-center justify-center"
                      aria-label="Selected"
                    >
                      <Check className="w-3 h-3 stroke-[3]" aria-hidden="true" />
                    </span>
                  )}
                </div>
                <div className="px-2.5 py-1.5">
                  <p className="text-[11px] text-[#D4D4DC] truncate">{img.name}</p>
                </div>
              </button>

              {images.length > 1 && (
                <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 absolute left-1.5 top-1.5 flex items-center gap-1 transition-opacity">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => onReorderImage(img.id, 'left')}
                    aria-label={`Move ${img.name} earlier`}
                    title="Move earlier"
                    className="w-5 h-5 rounded bg-black/80 text-[#D4D4DC] hover:text-[#F2B705] disabled:opacity-30 flex items-center justify-center cursor-pointer"
                  >
                    <ChevronLeft className="w-3 h-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={index === images.length - 1}
                    onClick={() => onReorderImage(img.id, 'right')}
                    aria-label={`Move ${img.name} later`}
                    title="Move later"
                    className="w-5 h-5 rounded bg-black/80 text-[#D4D4DC] hover:text-[#F2B705] disabled:opacity-30 flex items-center justify-center cursor-pointer"
                  >
                    <ChevronRight className="w-3 h-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveImage(img.id)}
                    aria-label={`Remove ${img.name}`}
                    title="Remove frame"
                    className="w-5 h-5 rounded bg-black/80 text-[#D4D4DC] hover:text-red-400 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          );
        })}

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="shrink-0 w-32 h-[106px] rounded-lg border border-dashed border-[#2C2C36] hover:border-[#F2B705]/60 bg-[#101014] hover:bg-[#14141A] flex flex-col items-center justify-center gap-1.5 text-[#8E8E9B] hover:text-[#F4F4F6] transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span className="text-xs font-medium">Add Frame</span>
        </button>
      </div>
    </section>
  );
}
