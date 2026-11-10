import React, { useRef, useState } from 'react';
import { UploadCloud, FileText, CheckCircle2, X } from 'lucide-react';

interface FileUploadBoxProps {
  id: string;
  label: string;
  sublabel: string;
  accept: string;
  file: File | null;
  onFileSelect: (file: File | null) => void;
  isMissing?: boolean;
}

export function FileUploadBox({
  id,
  label,
  sublabel,
  accept,
  file,
  onFileSelect,
  isMissing,
}: FileUploadBoxProps) {
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFileSelect(e.dataTransfer.files[0]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onFileSelect(e.target.files[0]);
    }
  };

  const formatBytes = (bytes: number) => {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="text-sm font-medium text-zinc-800">
          {label}
        </label>
        {file && (
          <span className="inline-flex items-center text-xs text-emerald-700 font-medium">
            <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-emerald-600" />
            Ready
          </span>
        )}
      </div>

      <input
        ref={inputRef}
        id={id}
        type="file"
        accept={accept}
        onChange={handleChange}
        className="hidden"
      />

      {file ? (
        <div className="flex items-center justify-between p-3.5 bg-zinc-50 border border-zinc-300 rounded-lg text-sm">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded bg-zinc-200 flex items-center justify-center text-zinc-700 shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="font-medium text-zinc-900 truncate">{file.name}</p>
              <p className="text-xs text-zinc-500">{formatBytes(file.size)}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onFileSelect(null);
              if (inputRef.current) inputRef.current.value = '';
            }}
            className="p-1 text-zinc-400 hover:text-zinc-700 hover:bg-zinc-200 rounded transition-colors"
            title="Remove file"
            aria-label={`Remove ${file.name}`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => {
            // Reachable and usable from the keyboard, like a button.
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          role="button"
          tabIndex={0}
          aria-label={`${label}. Choose a file or drop one here.`}
          className={`border-2 border-dashed rounded-lg p-4 text-center cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 ${
            isDragging
              ? 'border-zinc-900 bg-zinc-50'
              : isMissing
              ? 'border-rose-400 bg-rose-50/50 hover:bg-rose-50'
              : 'border-zinc-300 hover:border-zinc-400 bg-white hover:bg-zinc-50/60'
          }`}
        >
          <UploadCloud
            className={`w-6 h-6 mx-auto mb-1.5 ${isMissing ? 'text-rose-500' : 'text-zinc-400'}`}
          />
          <p className="text-xs font-medium text-zinc-800">
            <span className="text-zinc-900 underline underline-offset-2">Click to upload</span> or drag and drop
          </p>
          <p className="text-[11px] text-zinc-500 mt-0.5">{sublabel}</p>
        </div>
      )}
    </div>
  );
}
