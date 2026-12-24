import React, { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Image as ImageIcon, Link2, Trash2, Upload } from 'lucide-react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db as firestoreDb } from '../../lib/firebase';
import {
  AdBannerData,
  deleteAdBannerCloud,
  mapAdBannerDoc,
  saveAdBannerCloud,
} from '../../lib/firestoreApi';
import { compressBannerImage } from '../../lib/imageUpload';

const MAX_DATA_URL_LEN = 930_000;
const SAFE_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp|gif|avif|bmp);base64,/;
const SAFE_HTTP_URL_RE = /^https?:\/\/.+/i;

interface AdBannerSettingsCardProps {
  onToast: (msg: string) => void;
}

export const AdBannerSettingsCard: React.FC<AdBannerSettingsCardProps> = ({ onToast }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [savedBanner, setSavedBanner] = useState<AdBannerData | null>(null);
  const [imageData, setImageData] = useState('');
  const [imageMeta, setImageMeta] = useState<{
    width: number;
    height: number;
    kb: number | null;
  } | null>(null);
  const [alt, setAlt] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [fit, setFit] = useState<'cover' | 'contain'>('cover');
  const [enabled, setEnabled] = useState(true);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;

  const [compressing, setCompressing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    const unsub = onSnapshot(
      doc(firestoreDb, 'settings', 'adBanner'),
      (snap) => {
        if (!snap.exists()) {
          setSavedBanner(null);
          if (!dirtyRef.current) {
            setImageData('');
            setImageMeta(null);
            setAlt('');
            setLinkUrl('');
            setFit('cover');
            setEnabled(true);
          }
          return;
        }
        const mapped = mapAdBannerDoc(snap.data() as Record<string, unknown>);
        setSavedBanner(mapped);
        if (!dirtyRef.current) {
          setImageData(mapped.imageData);
          setAlt(mapped.alt);
          setLinkUrl(mapped.linkUrl);
          setFit(mapped.fit);
          setEnabled(mapped.enabled);
        }
      },
      () => {
        // Non-fatal if doc doesn't exist yet or listener disconnects
      }
    );
    return unsub;
  }, []);

  // Measure natural dimensions of saved banner image so admin always sees its actual size
  useEffect(() => {
    if (!imageData) {
      setImageMeta(null);
      return;
    }
    let active = true;
    const approxKb = Math.max(
      1,
      Math.round((((imageData.indexOf(',') >= 0 ? imageData.length - imageData.indexOf(',') - 1 : imageData.length) * 3) / 4) / 1024)
    );
    const probe = new Image();
    probe.onload = () => {
      if (!active) return;
      setImageMeta({
        width: probe.naturalWidth,
        height: probe.naturalHeight,
        kb: approxKb,
      });
    };
    probe.src = imageData;
    return () => {
      active = false;
    };
  }, [imageData]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setCompressing(true);
    setConfirmRemove(false);
    try {
      const result = await compressBannerImage(file);
      if (result.dataUrl.length > MAX_DATA_URL_LEN || !SAFE_DATA_URL_RE.test(result.dataUrl)) {
        onToast('This image is too large for the banner. Try a smaller JPG, PNG, or WebP.');
        return;
      }
      setImageData(result.dataUrl);
      setImageMeta({
        width: result.width,
        height: result.height,
        kb: Math.max(1, Math.round(result.approxBytes / 1024)),
      });
      if (!savedBanner) {
        setEnabled(true);
      }
      setDirty(true);
      onToast(`Image ready (${result.width}×${result.height}px) — click Save Banner to publish.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not process the selected image.');
    } finally {
      setCompressing(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageData) {
      onToast('Please upload a banner image first.');
      return;
    }
    const trimmedUrl = linkUrl.trim();
    if (trimmedUrl && !SAFE_HTTP_URL_RE.test(trimmedUrl)) {
      onToast('Link URL must start with https:// or http:// (or leave blank).');
      return;
    }
    if (imageData.length > MAX_DATA_URL_LEN || !SAFE_DATA_URL_RE.test(imageData)) {
      onToast('Banner image format or size is invalid. Please upload another image.');
      return;
    }

    setSaving(true);
    setConfirmRemove(false);
    try {
      await saveAdBannerCloud({
        imageData,
        alt: alt.trim(),
        linkUrl: trimmedUrl,
        fit,
        enabled,
      });
      setDirty(false);
      onToast(
        enabled
          ? 'Front banner saved and is now live across the full width of the booking page.'
          : 'Front banner saved (currently hidden from users).'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not save front banner.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (!savedBanner) {
      setImageData('');
      setImageMeta(null);
      setAlt('');
      setLinkUrl('');
      setFit('cover');
      setEnabled(true);
      setDirty(false);
      setConfirmRemove(false);
      return;
    }
    setRemoving(true);
    try {
      await deleteAdBannerCloud();
      setSavedBanner(null);
      setImageData('');
      setImageMeta(null);
      setAlt('');
      setLinkUrl('');
      setFit('cover');
      setEnabled(true);
      setDirty(false);
      setConfirmRemove(false);
      onToast('Front banner removed — the front page is back to normal.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Could not remove front banner.');
    } finally {
      setRemoving(false);
    }
  };

  const isLive = Boolean(savedBanner && savedBanner.enabled && savedBanner.imageData);
  const aspectRatio =
    imageMeta && imageMeta.height > 0 ? imageMeta.width / imageMeta.height : null;
  const resolutionHint = imageMeta
    ? imageMeta.width < 800
      ? {
          tone: 'warn' as const,
          text: `Small image (${imageMeta.width}×${imageMeta.height} px) — upload 1200×200 px for sharp full-width display`,
        }
      : aspectRatio && aspectRatio < 2.2
        ? {
            tone: 'warn' as const,
            text: `Tall image (${imageMeta.width}×${imageMeta.height} px) — 1200×200 px (6:1) fits best horizontally`,
          }
        : {
            tone: 'ok' as const,
            text: `Good horizontal fit (${imageMeta.width}×${imageMeta.height} px)`,
          }
    : null;

  return (
    <section className="card-3d space-y-5 rounded-2xl p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#0f7b7b] to-[#0a5c5c] text-white shadow-sm dark:from-[#3cb6b0] dark:to-[#1e7570] dark:text-[#071415]">
            <ImageIcon className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[#12292b] dark:text-[#e6f1f1]">
              Front Banner (Full Width)
            </h2>
            <p className="text-xs text-[#566d6f] dark:text-[#8ea8aa]">
              Displays horizontally across the full width of the booking page. Recommended upload
              size: <strong className="text-[#0a5c5c] dark:text-[#74efe7]">1200 × 200 px</strong>{' '}
              (6:1 ratio). When no image is uploaded, the page looks completely normal.
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ${
            isLive
              ? 'bg-[#e3f6eb] text-[#156b3a] dark:bg-[#163526] dark:text-[#5cd690]'
              : savedBanner?.imageData
                ? 'bg-[#fef3e0] text-[#8a5710] dark:bg-[#322612] dark:text-[#f2d089]'
                : 'bg-[#edf4f4] text-[#566d6f] dark:bg-[#192b2d] dark:text-[#8ea8aa]'
          }`}
        >
          {isLive ? (
            <>
              <Eye className="h-3.5 w-3.5" /> Live on Front Page
            </>
          ) : savedBanner?.imageData ? (
            <>
              <EyeOff className="h-3.5 w-3.5" /> Hidden
            </>
          ) : (
            'Not uploaded'
          )}
        </span>
      </div>

      {/* Recommended upload size banner visible while uploading */}
      <div className="grid gap-2 rounded-xl border border-[#cce4e3] bg-[#f4fbfa] px-3.5 py-2.5 text-xs sm:grid-cols-3 dark:border-[#244447] dark:bg-[#0f1f21]">
        <div>
          <span className="block text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">
            Recommended Size
          </span>
          <strong className="font-mono text-[#0a5c5c] dark:text-[#74efe7]">
            1200 × 200 px
          </strong>
        </div>
        <div>
          <span className="block text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">
            Ratio / Alternatives
          </span>
          <strong className="text-[#12292b] dark:text-[#e6f1f1]">
            6:1 · 1280×200 or 1200×250
          </strong>
        </div>
        <div>
          <span className="block text-[11px] text-[#566d6f] dark:text-[#8ea8aa]">
            Supported Formats
          </span>
          <strong className="text-[#12292b] dark:text-[#e6f1f1]">
            JPG, PNG, WebP, GIF (max ~900 KB)
          </strong>
        </div>
      </div>

      {/* Full-width Horizontal Preview */}
      <div className="space-y-2 rounded-xl border border-[#e5efef] bg-[#f7fbfb] p-3.5 dark:border-[#1e3133] dark:bg-[#0f1c1e]">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[#566d6f] dark:text-[#8ea8aa]">
          <span>Horizontal preview (full width on booking page)</span>
          {imageMeta && (
            <span className="font-mono text-[#12292b] dark:text-[#e6f1f1]">
              Uploaded: {imageMeta.width}×{imageMeta.height} px
              {imageMeta.kb != null ? ` · ${imageMeta.kb} KB` : ''}
            </span>
          )}
        </div>

        <div className="w-full py-1">
          {imageData ? (
            <div className="w-full overflow-hidden rounded-xl border border-[#cce4e3] bg-white shadow-sm dark:border-[#244447] dark:bg-[#142224]">
              <img
                src={imageData}
                alt={alt || 'Front banner preview'}
                className={
                  fit === 'contain'
                    ? 'block max-h-[200px] w-full object-contain'
                    : 'block aspect-[4/1] w-full object-cover sm:aspect-[5/1] md:aspect-[6/1]'
                }
              />
            </div>
          ) : (
            <div className="flex aspect-[6/1] min-h-[76px] w-full flex-col items-center justify-center rounded-xl border border-dashed border-[#bcd4d4] bg-white/70 px-3 text-center text-xs text-[#6b8284] dark:border-[#294043] dark:bg-[#142224]/70 dark:text-[#7e989a]">
              <span className="font-semibold text-[#395254] dark:text-[#b6cbcd]">
                1200 × 200 px horizontal banner area
              </span>
              <span className="mt-0.5 text-[11px]">
                No image uploaded · front page stays completely normal
              </span>
            </div>
          )}
        </div>

        {resolutionHint && (
          <p
            className={`text-[11px] font-semibold ${
              resolutionHint.tone === 'ok'
                ? 'text-[#156b3a] dark:text-[#5cd690]'
                : 'text-[#8a5710] dark:text-[#f2d089]'
            }`}
          >
            {resolutionHint.text}
          </p>
        )}
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={compressing || saving || removing}
            className="btn-3d-surface inline-flex min-h-[38px] items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-[#0a5c5c] disabled:opacity-60 dark:text-[#74efe7]"
          >
            <Upload className="h-3.5 w-3.5" />
            {compressing
              ? 'Processing image…'
              : imageData
                ? 'Change Banner Image'
                : 'Upload Banner Image'}
          </button>
          <span className="text-[11px] font-medium text-[#566d6f] dark:text-[#8ea8aa]">
            Recommended: <strong className="font-mono text-[#0a5c5c] dark:text-[#74efe7]">1200 × 200 px</strong> (6:1 horizontal)
          </span>

          {(savedBanner || imageData) && !confirmRemove && (
            <button
              type="button"
              onClick={() => setConfirmRemove(true)}
              disabled={saving || removing}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[#c0392b]/40 px-3 py-2 text-xs font-semibold text-[#c0392b] hover:bg-[#c0392b]/10 disabled:opacity-60 dark:text-[#ef7a6f]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove Banner
            </button>
          )}

          {confirmRemove && (
            <div className="inline-flex items-center gap-2 rounded-xl border border-[#c0392b]/40 bg-[#fdecea] px-3 py-1.5 text-xs dark:bg-[#3a1919]">
              <span className="font-semibold text-[#b42318] dark:text-[#ef7a6f]">
                Remove front banner?
              </span>
              <button
                type="button"
                disabled={removing}
                onClick={handleRemove}
                className="rounded-lg bg-[#c0392b] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#a93226] disabled:opacity-60"
              >
                {removing ? 'Removing…' : 'Yes, remove'}
              </button>
              <button
                type="button"
                disabled={removing}
                onClick={() => setConfirmRemove(false)}
                className="rounded-lg px-2 py-1 text-[11px] font-semibold text-[#566d6f] hover:bg-white/60 dark:text-[#b6cbcd]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
              Banner Description / Alt Text (optional)
            </label>
            <input
              type="text"
              maxLength={160}
              value={alt}
              onChange={(e) => {
                setAlt(e.target.value);
                setDirty(true);
              }}
              placeholder="e.g. Health camp offer this Sunday"
              className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:text-[#e6f1f1]"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">
              <span className="inline-flex items-center gap-1">
                <Link2 className="h-3.5 w-3.5" />
                Click Link URL (optional)
              </span>
            </label>
            <input
              type="text"
              maxLength={500}
              value={linkUrl}
              onChange={(e) => {
                setLinkUrl(e.target.value);
                setDirty(true);
              }}
              placeholder="https://example.com"
              className="input-3d w-full rounded-xl px-3 py-2 text-sm text-[#12292b] placeholder:text-[#8aa0a2] dark:text-[#e6f1f1]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#e5efef] pt-3.5 dark:border-[#1e3133]">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-[#566d6f] dark:text-[#8ea8aa]">Fit:</span>
              <div className="inline-flex overflow-hidden rounded-lg border border-[#d6e4e4] dark:border-[#294043]">
                <button
                  type="button"
                  onClick={() => {
                    setFit('cover');
                    setDirty(true);
                  }}
                  className={`px-2.5 py-1 text-xs font-semibold ${
                    fit === 'cover'
                      ? 'bg-[#0f7b7b] text-white dark:bg-[#3cb6b0] dark:text-[#071415]'
                      : 'bg-white text-[#566d6f] hover:bg-[#f2f8f8] dark:bg-[#142224] dark:text-[#8ea8aa]'
                  }`}
                >
                  Fill (Cover)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFit('contain');
                    setDirty(true);
                  }}
                  className={`px-2.5 py-1 text-xs font-semibold ${
                    fit === 'contain'
                      ? 'bg-[#0f7b7b] text-white dark:bg-[#3cb6b0] dark:text-[#071415]'
                      : 'bg-white text-[#566d6f] hover:bg-[#f2f8f8] dark:bg-[#142224] dark:text-[#8ea8aa]'
                  }`}
                >
                  Full Image (Contain)
                </button>
              </div>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#12292b] dark:text-[#e6f1f1]">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(e) => {
                  setEnabled(e.target.checked);
                  setDirty(true);
                }}
                className="h-4 w-4 rounded border-[#bcd4d4] accent-[#0f7b7b]"
              />
              Visible to users
            </label>
          </div>

          <button
            type="submit"
            disabled={saving || compressing || removing || !imageData}
            className="btn-3d-teal min-h-[40px] rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-60"
          >
            {saving ? 'Saving…' : 'Save Banner'}
          </button>
        </div>
      </form>
    </section>
  );
};
