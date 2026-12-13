import React from 'react';

interface KeycapProps {
  label: string;
  wide?: boolean;
  active?: boolean;
  size?: 'xs' | 'sm' | 'md';
}

/**
 * Authentic tactile video-game keycap graphic (drawn as a realistic physical beveled key)
 * Replaces ugly text brackets like "(Q)" or "[R]" across the entire game UI.
 */
export const Keycap: React.FC<KeycapProps> = ({
  label,
  wide = false,
  active = false,
  size = 'sm',
}) => {
  const isWide = wide || label.length > 2;
  const dims =
    size === 'xs'
      ? isWide
        ? { w: Math.max(44, label.length * 7 + 16), h: 18, fs: 9.5 }
        : { w: 18, h: 18, fs: 10 }
      : size === 'md'
        ? isWide
          ? { w: Math.max(66, label.length * 8.5 + 22), h: 26, fs: 11.5 }
          : { w: 26, h: 26, fs: 13 }
        : isWide
          ? { w: Math.max(54, label.length * 7.6 + 18), h: 22, fs: 10.5 }
          : { w: 22, h: 22, fs: 11.5 };

  const faceFill = active ? '#f5f3ee' : '#1b1d22';
  const sideFill = active ? '#b8b2a6' : '#090a0d';
  const strokeColor = active ? '#ffffff' : 'rgba(255,255,255,0.62)';
  const textColor = active ? '#090a0d' : '#ffffff';

  return (
    <svg
      width={dims.w}
      height={dims.h}
      viewBox={`0 0 ${dims.w} ${dims.h}`}
      className="inline-block shrink-0 align-middle"
      aria-hidden="true"
    >
      {/* Physical bottom key skirt / 3D depth */}
      <rect
        x="0.75"
        y="2"
        width={dims.w - 1.5}
        height={dims.h - 2.5}
        rx="3.5"
        fill={sideFill}
        stroke="rgba(0,0,0,0.95)"
        strokeWidth="1.2"
      />
      {/* Sculpted keycap top face */}
      <rect
        x="1"
        y="0.8"
        width={dims.w - 2}
        height={dims.h - 4.2}
        rx="3"
        fill={faceFill}
        stroke={strokeColor}
        strokeWidth="1"
      />
      {/* Top glossy bevel highlight */}
      <line
        x1="4"
        y1="2.2"
        x2={dims.w - 4}
        y2="2.2"
        stroke={active ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.28)'}
        strokeWidth="0.9"
        strokeLinecap="round"
      />
      {/* Key glyph */}
      <text
        x={dims.w / 2}
        y={(dims.h - 3) / 2 + 0.8}
        textAnchor="middle"
        dominantBaseline="central"
        fill={textColor}
        fontFamily="JetBrains Mono, monospace"
        fontWeight="700"
        fontSize={dims.fs}
        letterSpacing={isWide ? '0.4' : '0'}
      >
        {label}
      </text>
    </svg>
  );
};

interface MouseGlyphProps {
  highlight?: 'left' | 'right' | 'wheel';
  size?: number;
}

/**
 * Clean physical mouse button SVG icon (Left Click / Right Click / Scroll Wheel)
 */
export const MouseGlyph: React.FC<MouseGlyphProps> = ({ highlight = 'left', size = 20 }) => {
  return (
    <svg
      width={size * 0.8}
      height={size}
      viewBox="0 0 18 24"
      className="inline-block shrink-0 align-middle"
      aria-hidden="true"
    >
      {/* Mouse shell */}
      <rect
        x="1.5"
        y="1.5"
        width="15"
        height="21"
        rx="7.5"
        fill="#16181d"
        stroke="rgba(255,255,255,0.72)"
        strokeWidth="1.2"
      />
      {/* Left button highlight */}
      {highlight === 'left' && (
        <path d="M2.2 9.5 L2.2 8.5 C2.2 4.5 5 2.2 8.8 2.2 L8.8 9.5 Z" fill="#ffffff" />
      )}
      {/* Right button highlight */}
      {highlight === 'right' && (
        <path d="M9.2 9.5 L9.2 2.2 C13 2.2 15.8 4.5 15.8 8.5 L15.8 9.5 Z" fill="#ffffff" />
      )}
      {/* Divider lines */}
      <line x1="9" y1="2" x2="9" y2="10" stroke="rgba(255,255,255,0.45)" strokeWidth="1" />
      <line x1="2" y1="10" x2="16" y2="10" stroke="rgba(255,255,255,0.35)" strokeWidth="1" />
      {/* Scroll wheel */}
      <rect
        x="7.6"
        y="4.2"
        width="2.8"
        height="4.8"
        rx="1.2"
        fill={highlight === 'wheel' ? '#ffffff' : '#090a0d'}
        stroke="rgba(255,255,255,0.75)"
        strokeWidth="0.8"
      />
    </svg>
  );
};

interface BindingBadgeProps {
  binding: string;
  size?: 'xs' | 'sm' | 'md';
  active?: boolean;
}

/**
 * Renders the appropriate physical input graphic for any configurable binding:
 * - Mouse button / wheel -> MouseGlyph (+ crisp label when wheel or middle click)
 * - Keyboard code -> Beveled physical Keycap
 */
export const BindingBadge: React.FC<BindingBadgeProps> = ({
  binding,
  size = 'xs',
  active = false,
}) => {
  const mouseSize = size === 'md' ? 22 : size === 'sm' ? 19 : 16;
  if (binding === 'Mouse0') {
    return <MouseGlyph highlight="left" size={mouseSize} />;
  }
  if (binding === 'Mouse2') {
    return <MouseGlyph highlight="right" size={mouseSize} />;
  }
  if (binding === 'Wheel') {
    return <MouseGlyph highlight="wheel" size={mouseSize} />;
  }
  if (binding === 'Mouse1') {
    return (
      <span className="inline-flex items-center gap-1">
        <MouseGlyph highlight="wheel" size={mouseSize} />
        <Keycap label="MED" size={size} active={active} />
      </span>
    );
  }
  const label = formatShortKey(binding);
  return <Keycap label={label} size={size} active={active} />;
};

function formatShortKey(binding: string): string {
  switch (binding) {
    case 'Space':
      return 'ESPACIO';
    case 'ShiftLeft':
    case 'ShiftRight':
      return 'SHIFT';
    case 'ControlLeft':
    case 'ControlRight':
      return 'CTRL';
    case 'AltLeft':
    case 'AltRight':
      return 'ALT';
    case 'Tab':
      return 'TAB';
    case 'Enter':
      return 'ENTER';
    case 'Backspace':
      return 'BORRAR';
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    default:
      if (binding.startsWith('Key')) return binding.slice(3).toUpperCase();
      if (binding.startsWith('Digit')) return binding.slice(5);
      if (binding.startsWith('Numpad')) return `N${binding.slice(6)}`;
      return binding.toUpperCase().slice(0, 7);
  }
}

