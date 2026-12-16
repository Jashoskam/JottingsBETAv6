import React, { useState, useEffect } from 'react';
import { 
  Image as ImageIcon, 
  Layers, 
  Bookmark, 
  Paperclip, 
  Check, 
  X, 
  Maximize2, 
  Sparkles,
  AlignLeft,
  AlignCenter,
  AlignRight,
  Info
} from 'lucide-react';

interface ImagePasteModalProps {
  isOpen: boolean;
  imageDataUrl: string;
  imageFile?: File | null;
  onClose: () => void;
  onInsertAsImageBlock: (options: {
    caption?: string;
    width?: number;
    wrap?: 'none' | 'left' | 'right' | 'center';
  }) => void;
  onInsertAsDiagramBlock: () => void;
  onSetAsBanner: () => void;
  onAddToAttachments: () => void;
}

export const ImagePasteModal: React.FC<ImagePasteModalProps> = ({
  isOpen,
  imageDataUrl,
  imageFile,
  onClose,
  onInsertAsImageBlock,
  onInsertAsDiagramBlock,
  onSetAsBanner,
  onAddToAttachments,
}) => {
  const [selectedOption, setSelectedOption] = useState<'image' | 'diagram' | 'banner' | 'attachment'>('image');
  const [caption, setCaption] = useState('');
  const [imageWidth, setImageWidth] = useState<number>(640);
  const [imageWrap, setImageWrap] = useState<'none' | 'left' | 'right' | 'center'>('center');
  const [imageDimensions, setImageDimensions] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    if (!imageDataUrl) return;
    const img = new Image();
    img.onload = () => {
      setImageDimensions({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.src = imageDataUrl;
  }, [imageDataUrl]);

  // Handle hotkeys: 1, 2, 3, 4, Enter, Esc
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === '1') {
        setSelectedOption('image');
      } else if (e.key === '2') {
        setSelectedOption('diagram');
      } else if (e.key === '3') {
        setSelectedOption('banner');
      } else if (e.key === '4') {
        setSelectedOption('attachment');
      } else if (e.key === 'Enter' && !e.shiftKey) {
        // If typing in caption input, enter should confirm
        e.preventDefault();
        handleConfirm();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, selectedOption, caption, imageWidth, imageWrap]);

  if (!isOpen || !imageDataUrl) return null;

  const handleConfirm = () => {
    if (selectedOption === 'image') {
      onInsertAsImageBlock({
        caption: caption.trim() || undefined,
        width: imageWidth,
        wrap: imageWrap,
      });
    } else if (selectedOption === 'diagram') {
      onInsertAsDiagramBlock();
    } else if (selectedOption === 'banner') {
      onSetAsBanner();
    } else if (selectedOption === 'attachment') {
      onAddToAttachments();
    }
    onClose();
  };

  const fileSizeLabel = imageFile?.size 
    ? `${(imageFile.size / 1024).toFixed(1)} KB` 
    : `${(Math.round((imageDataUrl.length * 3) / 4) / 1024).toFixed(1)} KB`;

  const fileName = imageFile?.name || 'Clipboard Image.png';

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in duration-200">
      <div 
        className="bg-[#18191d] border border-neutral-700/80 text-white w-full max-w-2xl rounded-3xl shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-neutral-800 flex items-center justify-between bg-neutral-900/60">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-indigo-600/20 text-indigo-400 rounded-2xl border border-indigo-500/30">
              <ImageIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                <span>Pasted Image from Clipboard</span>
                <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-indigo-950 text-indigo-300 border border-indigo-800">
                  Ctrl+V
                </span>
              </h2>
              <p className="text-xs text-neutral-400 mt-0.5">
                Choose how to insert this graphic into your document
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-white bg-neutral-800/80 hover:bg-neutral-800 rounded-xl transition-colors cursor-pointer"
            title="Cancel (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-5 overflow-y-auto max-h-[75vh]">
          {/* Image Preview & Details Card */}
          <div className="bg-neutral-900/80 border border-neutral-800 rounded-2xl p-3.5 flex flex-col sm:flex-row items-center gap-4">
            <div className="w-full sm:w-44 h-32 rounded-xl overflow-hidden bg-black/60 border border-neutral-800 shrink-0 flex items-center justify-center relative group">
              <img
                src={imageDataUrl}
                alt="Clipboard Preview"
                className="max-w-full max-h-full object-contain"
              />
              <span className="absolute bottom-1 right-1 text-[9px] font-mono bg-black/80 px-1.5 py-0.5 rounded text-neutral-300">
                {imageDimensions ? `${imageDimensions.width}×${imageDimensions.height}` : 'Image'}
              </span>
            </div>

            <div className="flex-1 w-full space-y-1.5 text-xs text-neutral-300">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-white truncate max-w-[200px]" title={fileName}>
                  {fileName}
                </span>
                <span className="text-[11px] font-mono text-neutral-400 bg-neutral-800 px-2 py-0.5 rounded-md">
                  {fileSizeLabel}
                </span>
              </div>
              <p className="text-[11px] text-neutral-400 leading-relaxed">
                Detected image data in clipboard buffer. Select destination format below or press <kbd className="px-1 py-0.5 bg-neutral-800 rounded text-[10px] font-mono text-neutral-200">Enter</kbd> to insert.
              </p>
            </div>
          </div>

          {/* Destination Options Grid */}
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-neutral-400">
              Select Insertion Option
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Option 1: Image Block */}
              <button
                type="button"
                onClick={() => setSelectedOption('image')}
                className={`p-3.5 rounded-2xl text-left border transition-all cursor-pointer flex items-start gap-3 relative ${
                  selectedOption === 'image'
                    ? 'bg-indigo-600/15 border-indigo-500 text-white shadow-lg shadow-indigo-950/30'
                    : 'bg-neutral-900/60 border-neutral-800 text-neutral-300 hover:bg-neutral-900 hover:border-neutral-700'
                }`}
              >
                <div className={`p-2 rounded-xl shrink-0 ${
                  selectedOption === 'image' ? 'bg-indigo-600 text-white' : 'bg-neutral-800 text-neutral-400'
                }`}>
                  <ImageIcon className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs">Standard Image Block</span>
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-neutral-800 text-neutral-300">1</span>
                  </div>
                  <p className="text-[11px] text-neutral-400 mt-0.5">
                    Embeds with caption, responsive width, text wrapping & zoom controls.
                  </p>
                </div>
                {selectedOption === 'image' && (
                  <div className="absolute top-2.5 right-2.5">
                    <Check className="w-4 h-4 text-indigo-400" />
                  </div>
                )}
              </button>

              {/* Option 2: Diagram Block */}
              <button
                type="button"
                onClick={() => setSelectedOption('diagram')}
                className={`p-3.5 rounded-2xl text-left border transition-all cursor-pointer flex items-start gap-3 relative ${
                  selectedOption === 'diagram'
                    ? 'bg-indigo-600/15 border-indigo-500 text-white shadow-lg shadow-indigo-950/30'
                    : 'bg-neutral-900/60 border-neutral-800 text-neutral-300 hover:bg-neutral-900 hover:border-neutral-700'
                }`}
              >
                <div className={`p-2 rounded-xl shrink-0 ${
                  selectedOption === 'diagram' ? 'bg-indigo-600 text-white' : 'bg-neutral-800 text-neutral-400'
                }`}>
                  <Layers className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs">Diagram & Annotations</span>
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-neutral-800 text-neutral-300">2</span>
                  </div>
                  <p className="text-[11px] text-neutral-400 mt-0.5">
                    Open in freehand diagram whiteboard canvas for visual markup.
                  </p>
                </div>
                {selectedOption === 'diagram' && (
                  <div className="absolute top-2.5 right-2.5">
                    <Check className="w-4 h-4 text-indigo-400" />
                  </div>
                )}
              </button>

              {/* Option 3: Document Cover Banner */}
              <button
                type="button"
                onClick={() => setSelectedOption('banner')}
                className={`p-3.5 rounded-2xl text-left border transition-all cursor-pointer flex items-start gap-3 relative ${
                  selectedOption === 'banner'
                    ? 'bg-indigo-600/15 border-indigo-500 text-white shadow-lg shadow-indigo-950/30'
                    : 'bg-neutral-900/60 border-neutral-800 text-neutral-300 hover:bg-neutral-900 hover:border-neutral-700'
                }`}
              >
                <div className={`p-2 rounded-xl shrink-0 ${
                  selectedOption === 'banner' ? 'bg-indigo-600 text-white' : 'bg-neutral-800 text-neutral-400'
                }`}>
                  <Bookmark className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs">Document Cover Banner</span>
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-neutral-800 text-neutral-300">3</span>
                  </div>
                  <p className="text-[11px] text-neutral-400 mt-0.5">
                    Set as the top header hero banner image for this note.
                  </p>
                </div>
                {selectedOption === 'banner' && (
                  <div className="absolute top-2.5 right-2.5">
                    <Check className="w-4 h-4 text-indigo-400" />
                  </div>
                )}
              </button>

              {/* Option 4: Attachment / Source Reference */}
              <button
                type="button"
                onClick={() => setSelectedOption('attachment')}
                className={`p-3.5 rounded-2xl text-left border transition-all cursor-pointer flex items-start gap-3 relative ${
                  selectedOption === 'attachment'
                    ? 'bg-indigo-600/15 border-indigo-500 text-white shadow-lg shadow-indigo-950/30'
                    : 'bg-neutral-900/60 border-neutral-800 text-neutral-300 hover:bg-neutral-900 hover:border-neutral-700'
                }`}
              >
                <div className={`p-2 rounded-xl shrink-0 ${
                  selectedOption === 'attachment' ? 'bg-indigo-600 text-white' : 'bg-neutral-800 text-neutral-400'
                }`}>
                  <Paperclip className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs">Vault Source Attachment</span>
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-neutral-800 text-neutral-300">4</span>
                  </div>
                  <p className="text-[11px] text-neutral-400 mt-0.5">
                    Save to Sources drawer for reference and AI Studio context.
                  </p>
                </div>
                {selectedOption === 'attachment' && (
                  <div className="absolute top-2.5 right-2.5">
                    <Check className="w-4 h-4 text-indigo-400" />
                  </div>
                )}
              </button>
            </div>
          </div>

          {/* Conditional Options for Image Block */}
          {selectedOption === 'image' && (
            <div className="p-4 bg-neutral-900/60 border border-neutral-800/80 rounded-2xl space-y-3.5 animate-in fade-in duration-150">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-neutral-300">
                  Optional Caption / Figure Title
                </label>
                <input
                  type="text"
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="e.g. Figure 1: System architecture diagram or schematic"
                  className="w-full px-3 py-2 bg-neutral-950 border border-neutral-800 rounded-xl text-xs text-white placeholder:text-neutral-500 focus:outline-none focus:border-indigo-500"
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {/* Width Selector */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-neutral-400">
                    Display Width
                  </label>
                  <div className="flex items-center gap-1 bg-neutral-950 p-1 rounded-xl border border-neutral-800 text-xs">
                    {[
                      { label: 'Compact', val: 420 },
                      { label: 'Medium', val: 640 },
                      { label: 'Full', val: 960 },
                    ].map((w) => (
                      <button
                        key={w.label}
                        type="button"
                        onClick={() => setImageWidth(w.val)}
                        className={`flex-1 py-1 rounded-lg font-medium transition-colors cursor-pointer text-center ${
                          imageWidth === w.val
                            ? 'bg-indigo-600 text-white font-bold'
                            : 'text-neutral-400 hover:text-white'
                        }`}
                      >
                        {w.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Text Wrap Selector */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-neutral-400">
                    Text Wrapping
                  </label>
                  <div className="flex items-center gap-1 bg-neutral-950 p-1 rounded-xl border border-neutral-800 text-xs">
                    {[
                      { label: 'Center', val: 'center' as const, icon: AlignCenter },
                      { label: 'Left', val: 'left' as const, icon: AlignLeft },
                      { label: 'Right', val: 'right' as const, icon: AlignRight },
                    ].map((align) => {
                      const Icon = align.icon;
                      return (
                        <button
                          key={align.label}
                          type="button"
                          onClick={() => setImageWrap(align.val)}
                          className={`flex-1 py-1 rounded-lg font-medium transition-colors cursor-pointer flex items-center justify-center gap-1 ${
                            imageWrap === align.val
                              ? 'bg-indigo-600 text-white font-bold'
                              : 'text-neutral-400 hover:text-white'
                          }`}
                        >
                          <Icon className="w-3 h-3" />
                          <span>{align.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3.5 border-t border-neutral-800 bg-neutral-900/40 flex items-center justify-between text-xs">
          <div className="text-neutral-400 flex items-center gap-2 text-[11px]">
            <Info className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span>Hotkeys: Press <kbd className="px-1 py-0.5 bg-neutral-800 border border-neutral-700 rounded text-[10px] font-mono">1 - 4</kbd> to choose, <kbd className="px-1 py-0.5 bg-neutral-800 border border-neutral-700 rounded text-[10px] font-mono">Enter</kbd> to insert</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 bg-neutral-800 hover:bg-neutral-700 text-neutral-300 hover:text-white rounded-xl font-medium transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              className="px-5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl shadow-lg shadow-indigo-600/30 transition-all cursor-pointer flex items-center gap-1.5 hover:scale-102"
            >
              <Check className="w-4 h-4" />
              <span>Confirm & Insert</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
