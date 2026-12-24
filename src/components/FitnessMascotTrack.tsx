import React, { useEffect, useRef } from 'react';
import lottie from 'lottie-web/build/player/lottie_light';
import {
  FITNESS_MASCOT_LOTTIE,
  getFitnessMascotProgress,
} from '../lib/fitnessMascotLottie';

/**
 * Tiny Hospital / Clinic back layer (z-0): ground shadow, glowing lobby doorway, and right entrance pillar.
 * Sits behind the mascot so the happy patient visibly exits through the hospital doors.
 */
const TinyHospitalBack: React.FC = () => (
  <svg
    viewBox="0 0 54 38"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="h-full w-full"
  >
    {/* Subtle ground shadow */}
    <ellipse cx="24" cy="36.2" rx="22" ry="1.4" fill="#043844" fillOpacity="0.34" />
    {/* Right-side hospital wall behind exiting patient */}
    <rect x="38" y="13" width="8.5" height="23" rx="1" fill="#D5F3F2" />
    {/* Illuminated hospital lobby doorway */}
    <rect x="25.5" y="20" width="13.5" height="16" rx="1.2" fill="#053E4B" />
    <rect x="27" y="21.5" width="10.5" height="14.5" rx="0.8" fill="#138492" fillOpacity="0.72" />
    <rect x="29.2" y="23.2" width="6" height="2.4" rx="0.6" fill="#A9FAF2" fillOpacity="0.82" />
  </svg>
);

/**
 * Tiny Hospital / Clinic front facade layer (z-20):
 * Multi-wing hospital silhouette with bright white medical signboard & red cross,
 * 2x2 side-wing windows, upper floor windows, and entrance canopy.
 */
const TinyHospitalFront: React.FC = () => (
  <svg
    viewBox="0 0 54 38"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="h-full w-full"
  >
    {/* Left side hospital wing */}
    <path
      d="M2 15.2C2 14.37 2.67 13.7 3.5 13.7H15V36H3.5C2.67 36 2 35.33 2 34.5V15.2Z"
      fill="#EAF9F9"
    />
    <rect x="1.5" y="12.4" width="13.5" height="2.1" rx="0.9" fill="#097988" />
    {/* 2x2 left wing hospital windows */}
    <rect x="4.3" y="16.8" width="3.6" height="3.2" rx="0.7" fill="#1AD4C4" stroke="#09818E" strokeWidth="0.7" />
    <rect x="9.3" y="16.8" width="3.6" height="3.2" rx="0.7" fill="#1AD4C4" stroke="#09818E" strokeWidth="0.7" />
    <rect x="4.3" y="22.2" width="3.6" height="3.2" rx="0.7" fill="#1AD4C4" stroke="#09818E" strokeWidth="0.7" />
    <rect x="9.3" y="22.2" width="3.6" height="3.2" rx="0.7" fill="#1AD4C4" stroke="#09818E" strokeWidth="0.7" />

    {/* Main taller central hospital block (cuts open around doorway x=26.5..39) */}
    <path
      d="M14 9.5C14 8.67 14.67 8 15.5 8H45C45.83 8 46.5 8.67 46.5 9.5V20.5H26.8V36H14V9.5Z"
      fill="#FFFFFF"
    />
    {/* Right pillar framing the entrance */}
    <rect x="39.2" y="20" width="7.3" height="16" fill="#E4F7F6" />
    <rect x="42" y="22.2" width="2.8" height="3.2" rx="0.6" fill="#1AD4C4" stroke="#09818E" strokeWidth="0.7" />

    {/* Rooftop teal parapet */}
    <rect x="13" y="6.8" width="34.5" height="2.8" rx="1.1" fill="#086E7D" />
    <rect x="13" y="8.6" width="34.5" height="1.1" fill="#1AD4C4" />

    {/* Prominent hospital cross signboard on top */}
    <rect
      x="24.2"
      y="1"
      width="12"
      height="7.6"
      rx="1.8"
      fill="#FFFFFF"
      stroke="#086E7D"
      strokeWidth="1"
    />
    {/* Vivid medical red cross */}
    <path
      d="M30.2 2.4V7.2M27.8 4.8H32.6"
      stroke="#EF4444"
      strokeWidth="1.9"
      strokeLinecap="round"
    />

    {/* Upper ward windows */}
    <rect x="17.2" y="12" width="5.5" height="4.2" rx="0.9" fill="#1AD4C4" fillOpacity="0.88" stroke="#0A8996" strokeWidth="0.8" />
    <rect x="27.4" y="12" width="5.5" height="4.2" rx="0.9" fill="#1AD4C4" fillOpacity="0.88" stroke="#0A8996" strokeWidth="0.8" />
    <rect x="37.6" y="12" width="5.5" height="4.2" rx="0.9" fill="#1AD4C4" fillOpacity="0.88" stroke="#0A8996" strokeWidth="0.8" />

    {/* Reception lower window */}
    <rect x="17.2" y="21.8" width="6.2" height="5.2" rx="1" fill="#1AD4C4" fillOpacity="0.85" stroke="#0A8996" strokeWidth="0.8" />
    <path d="M18.4 23L20.3 25.8" stroke="#FFFFFF" strokeWidth="0.8" strokeLinecap="round" strokeOpacity="0.7" />

    {/* Hospital entrance canopy & left glass jamb */}
    <rect x="25.2" y="18.6" width="15.2" height="2.3" rx="1" fill="#09818E" />
    <rect x="25.2" y="18.6" width="15.2" height="0.9" rx="0.4" fill="#7AF5EA" fillOpacity="0.9" />
    <rect x="25.6" y="20.6" width="1.6" height="15.4" fill="#BBECE9" />

    {/* Entrance step */}
    <rect x="25" y="35.1" width="14.6" height="1.2" rx="0.5" fill="#7AF5EA" />
  </svg>
);

/**
 * Tiny Home back layer (z-0): cozy warm doorway interior and left wall edge.
 */
const TinyHomeBack: React.FC = () => (
  <svg
    viewBox="0 0 40 34"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="h-full w-full"
  >
    <ellipse cx="23" cy="32.2" rx="14.5" ry="1.4" fill="#043844" fillOpacity="0.34" />
    <rect x="9.5" y="14.5" width="5" height="17.5" fill="#E8F4F4" />
    <rect x="13" y="18" width="9.5" height="14" rx="1.2" fill="#6E3B26" />
    <rect x="14.2" y="19.2" width="7" height="12.8" rx="0.8" fill="#FFB380" fillOpacity="0.72" />
    <rect x="15.5" y="21" width="4.4" height="3.5" rx="0.6" fill="#FFE8A3" fillOpacity="0.9" />
  </svg>
);

/**
 * Tiny Home front facade layer (z-20): sloped orange roof, chimney, right wall & lit window.
 */
const TinyHomeFront: React.FC = () => (
  <svg
    viewBox="0 0 40 34"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className="h-full w-full"
  >
    <rect x="28.5" y="5" width="3.8" height="6.8" rx="0.8" fill="#E67432" />
    <circle cx="30.8" cy="3.2" r="1.1" fill="#FFFFFF" fillOpacity="0.45" />
    <path
      d="M9.5 14.5H35.5V30.5C35.5 31.33 34.83 32 34 32H21.2V18.2H9.5V14.5Z"
      fill="#FFF9F3"
    />
    <rect x="9.5" y="17.5" width="3.8" height="14.5" fill="#F6EBE1" />
    <path
      d="M6.8 15.6L22.5 5.2L38.2 15.6C38.6 15.9 38.4 16.6 37.8 16.6H7.2C6.6 16.6 6.4 15.9 6.8 15.6Z"
      fill="#FF8C42"
    />
    <path d="M9.4 15L22.5 6.4L35.6 15" stroke="#FFC299" strokeWidth="1" strokeLinecap="round" />
    <rect x="24.5" y="20" width="7.6" height="6.2" rx="1.2" fill="#FFE169" stroke="#FF8C42" strokeWidth="0.9" />
    <path d="M28.3 20.4V25.8M24.9 23.1H31.7" stroke="#E67432" strokeWidth="0.7" strokeOpacity="0.75" />
    <rect x="12.5" y="16.8" width="9.8" height="1.8" rx="0.8" fill="#0A939E" />
    <rect x="20.6" y="18.2" width="1.6" height="13.8" fill="#F0DFD0" />
    <rect x="12.8" y="31.2" width="9.8" height="1.2" rx="0.5" fill="#FFB380" />
  </svg>
);

function fadeWindow(u: number, start: number, peakIn: number, peakOut: number, end: number): number {
  if (u <= start || u >= end) return 0;
  if (u < peakIn) return (u - start) / (peakIn - start);
  if (u > peakOut) return (end - u) / (end - peakOut);
  return 1;
}

export const FitnessMascotTrack: React.FC = () => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const clinicRef = useRef<HTMLDivElement | null>(null);
  const homeRef = useRef<HTMLDivElement | null>(null);
  const runnerRef = useRef<HTMLDivElement | null>(null);
  const bubble1Ref = useRef<HTMLDivElement | null>(null);
  const bubble2Ref = useRef<HTMLDivElement | null>(null);
  const lottieContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const trackEl = trackRef.current;
    const clinicEl = clinicRef.current;
    const homeEl = homeRef.current;
    const runnerEl = runnerRef.current;
    const bubble1El = bubble1Ref.current;
    const bubble2El = bubble2Ref.current;
    const containerEl = lottieContainerRef.current;
    if (!trackEl || !runnerEl || !containerEl) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    let trackWidth = trackEl.clientWidth || 340;
    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver((entries) => {
            for (const entry of entries) {
              if (entry.contentRect.width > 0) {
                trackWidth = entry.contentRect.width;
              }
            }
          })
        : null;
    ro?.observe(trackEl);

    const anim = lottie.loadAnimation({
      container: containerEl,
      renderer: 'svg',
      loop: !prefersReducedMotion,
      autoplay: !prefersReducedMotion,
      animationData: FITNESS_MASCOT_LOTTIE,
      rendererSettings: {
        preserveAspectRatio: 'xMidYMid meet',
        progressiveLoad: true,
      },
    });

    const positionBubble = (
      el: HTMLDivElement | null,
      charCenterX: number,
      hospitalWidth: number,
      homeWidth: number,
      opacity: number
    ) => {
      if (!el) return;
      const bw = el.offsetWidth || 108;
      const minX = hospitalWidth + 2;
      const maxX = Math.max(minX, trackWidth - homeWidth - bw - 2);
      const targetX = Math.max(minX, Math.min(maxX, charCenterX - bw / 2));
      const floatY = opacity > 0 ? (1 - opacity) * 3 : 3;
      el.style.transform = `translate3d(${targetX.toFixed(2)}px, ${floatY.toFixed(2)}px, 0)`;
      el.style.opacity = opacity.toFixed(3);
    };

    const syncHorizontalPosition = (frame: number) => {
      const charSize = runnerEl.offsetWidth || 30;
      const hospitalWidth = clinicEl?.offsetWidth || 46;
      const homeWidth = homeEl?.offsetWidth || 34;

      // Start inside hospital entrance (~58% across hospital) and end inside home doorway (~48% across home)
      const startX = hospitalWidth * 0.58 - charSize / 2;
      const endX = trackWidth - homeWidth * 0.48 - charSize / 2;
      const travelSpan = Math.max(40, endX - startX);

      const u = prefersReducedMotion ? 0.5 : getFitnessMascotProgress(frame);
      const x = startX + u * travelSpan;

      let opacity = 1;
      if (!prefersReducedMotion) {
        if (u < 0.035) {
          opacity = Math.max(0, u / 0.035);
        } else if (u > 0.965) {
          opacity = Math.max(0, (1 - u) / 0.035);
        }
      }

      runnerEl.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`;
      runnerEl.style.opacity = opacity.toFixed(3);

      const charCenterX = x + charSize / 2;
      // Bubble 1: "Now I'm feeling good!" (0.07..0.41), then clear gap (0.41..0.57), then Bubble 2: "Doctor is amazing!" (0.57..0.91)
      const b1Opacity = prefersReducedMotion ? 1 : fadeWindow(u, 0.07, 0.12, 0.36, 0.41);
      const b2Opacity = prefersReducedMotion ? 0 : fadeWindow(u, 0.57, 0.62, 0.86, 0.91);

      positionBubble(bubble1El, charCenterX, hospitalWidth, homeWidth, b1Opacity);
      positionBubble(bubble2El, charCenterX, hospitalWidth, homeWidth, b2Opacity);
    };

    if (prefersReducedMotion) {
      anim.goToAndStop(300, true);
      syncHorizontalPosition(300);
    } else {
      syncHorizontalPosition(0);
      anim.addEventListener('enterFrame', (ev) => {
        syncHorizontalPosition(ev.currentTime);
      });
    }

    return () => {
      ro?.disconnect();
      anim.destroy();
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute right-0 bottom-[25px] left-0 h-[44px] overflow-hidden sm:bottom-[26px] sm:h-[48px]"
    >
      <div className="relative mx-auto h-full max-w-6xl px-2.5 sm:px-6">
        <div ref={trackRef} className="relative h-full w-full">
          {/* Subtle ground guide line right above the white nav pill */}
          <div className="absolute right-1 bottom-[2px] left-1 border-b border-white/15" />

          {/* Left: Tiny Hospital / Clinic (back layer behind character) */}
          <div
            ref={clinicRef}
            className="absolute bottom-0 left-0 z-0 h-[32px] w-[46px] drop-shadow-[0_1px_3px_rgba(4,44,56,0.3)] sm:h-[36px] sm:w-[52px]"
          >
            <TinyHospitalBack />
          </div>

          {/* Right: Tiny Home (back layer behind character) */}
          <div
            ref={homeRef}
            className="absolute right-0 bottom-0 z-0 h-[30px] w-[34px] drop-shadow-[0_1px_3px_rgba(4,44,56,0.3)] sm:h-[34px] sm:w-[38px]"
          >
            <TinyHomeBack />
          </div>

          {/* Tiny happy speech bubbles floating above the character with a clear gap between phrases */}
          <div
            ref={bubble1Ref}
            className="absolute bottom-[28px] left-0 z-30 will-change-transform sm:bottom-[31px]"
            style={{ opacity: 0 }}
          >
            <div className="relative whitespace-nowrap rounded-full bg-white/95 px-2 py-[1.5px] text-[9px] font-bold tracking-tight text-[#074d56] shadow-[0_2px_6px_rgba(4,44,56,0.28)] sm:px-2.5 sm:text-[10px]">
              Now I&apos;m feeling good! 😊
              <span className="absolute -bottom-[3px] left-1/2 h-0 w-0 -translate-x-1/2 border-x-[3.5px] border-t-[3.5px] border-x-transparent border-t-white/95" />
            </div>
          </div>

          <div
            ref={bubble2Ref}
            className="absolute bottom-[28px] left-0 z-30 will-change-transform sm:bottom-[31px]"
            style={{ opacity: 0 }}
          >
            <div className="relative whitespace-nowrap rounded-full bg-[#fffdf7]/95 px-2 py-[1.5px] text-[9px] font-bold tracking-tight text-[#074d56] shadow-[0_2px_6px_rgba(4,44,56,0.28)] sm:px-2.5 sm:text-[10px]">
              Doctor is amazing! ⭐
              <span className="absolute -bottom-[3px] left-1/2 h-0 w-0 -translate-x-1/2 border-x-[3.5px] border-t-[3.5px] border-x-transparent border-t-[#fffdf7]/95" />
            </div>
          </div>

          {/* Middle layer: Tiny happy character moving left to right */}
          <div
            ref={runnerRef}
            className="absolute bottom-0 left-0 z-10 will-change-transform"
            style={{ transform: 'translate3d(0px, 0, 0)', opacity: 0 }}
          >
            <div
              ref={lottieContainerRef}
              className="h-[28px] w-[28px] drop-shadow-[0_2px_4px_rgba(4,44,56,0.34)] sm:h-[32px] sm:w-[32px]"
            />
          </div>

          {/* Front facade masks so the tiny guy steps out of the hospital & walks inside home */}
          <div className="pointer-events-none absolute bottom-0 left-0 z-20 h-[32px] w-[46px] sm:h-[36px] sm:w-[52px]">
            <TinyHospitalFront />
          </div>
          <div className="pointer-events-none absolute right-0 bottom-0 z-20 h-[30px] w-[34px] sm:h-[34px] sm:w-[38px]">
            <TinyHomeFront />
          </div>
        </div>
      </div>
    </div>
  );
};
