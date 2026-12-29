import React, { useEffect, useId, useState } from 'react';
import { Stethoscope } from 'lucide-react';
import type { MedicalAvatarId } from '../types';
import avatarRookieImg from '../assets/images/avatar_rookie_1798576286118.jpg';
import avatarNightOwlImg from '../assets/images/avatar_nightowl_1798576284464.jpg';
import avatarOrthoImg from '../assets/images/avatar_ortho_1798576284409.jpg';
import avatarPathologistImg from '../assets/images/avatar_pathologist_1798576284826.jpg';
import avatarPsychiatristImg from '../assets/images/avatar_psychiatrist_1798576287080.jpg';
import avatarAnesthetistImg from '../assets/images/avatar_anesthetist_1798576287656.jpg';
import avatarSurgeonImg from '../assets/images/avatar_surgeon_1798570608407.jpg';
import avatarCardiologistImg from '../assets/images/avatar_cardiologist_1798570609247.jpg';
import avatarNeurologistImg from '../assets/images/avatar_neurologist_1798570609415.jpg';
import avatarResidentImg from '../assets/images/avatar_resident_1798570609151.jpg';
import avatarRadiologistImg from '../assets/images/avatar_radiologist_1798570610500.jpg';
import avatarPediatricianImg from '../assets/images/avatar_pediatrician_1798570610431.jpg';

export interface MedicalAvatarOption {
  id: MedicalAvatarId;
  label: string;
  role: string;
  tagline: string;
  src: string;
  accent: string;
}

export const MEDICAL_AVATARS: MedicalAvatarOption[] = [
  {
    id: 'rookie',
    label: 'Med Rookie',
    role: 'Med Rookie',
    tagline: 'Day-one energy & fresh white coat',
    src: avatarRookieImg,
    accent: 'from-[#34C759]/22 to-[#5AC8FA]/20',
  },
  {
    id: 'night_owl',
    label: '3 AM Call',
    role: 'Night-Shift ER',
    tagline: 'Powered by double espresso & triage',
    src: avatarNightOwlImg,
    accent: 'from-[#5856D6]/24 to-[#0A84FF]/20',
  },
  {
    id: 'radiologist',
    label: 'Scan Hawk',
    role: 'Radiologist',
    tagline: 'Spots subtle shadows in dark rooms',
    src: avatarRadiologistImg,
    accent: 'from-[#007AFF]/20 to-[#5856D6]/18',
  },
  {
    id: 'neurologist',
    label: 'Brainiac',
    role: 'Neurologist',
    tagline: 'Localizes the lesion before breakfast',
    src: avatarNeurologistImg,
    accent: 'from-[#5856D6]/20 to-[#AF52DE]/20',
  },
  {
    id: 'surgeon',
    label: 'Scalpel Pro',
    role: 'General Surgeon',
    tagline: 'Steady hands under exam pressure',
    src: avatarSurgeonImg,
    accent: 'from-[#0A84FF]/20 to-[#5AC8FA]/20',
  },
  {
    id: 'cardiologist',
    label: 'Pulse Ace',
    role: 'Cardiologist',
    tagline: 'Reads every ECG strip at a glance',
    src: avatarCardiologistImg,
    accent: 'from-[#FF3B30]/18 to-[#FF9500]/18',
  },
  {
    id: 'ortho',
    label: 'Ortho Bro',
    role: 'Orthopedics',
    tagline: 'Strong bones & fast trauma calls',
    src: avatarOrthoImg,
    accent: 'from-[#FF9500]/22 to-[#FF3B30]/18',
  },
  {
    id: 'pathologist',
    label: 'Slide Sleuth',
    role: 'Pathologist',
    tagline: 'Knows every stain & biopsy clue',
    src: avatarPathologistImg,
    accent: 'from-[#30B0C7]/22 to-[#34C759]/20',
  },
  {
    id: 'psychiatrist',
    label: 'Mind Doc',
    role: 'Psychiatrist',
    tagline: 'Calm focus & zero panic traps',
    src: avatarPsychiatristImg,
    accent: 'from-[#AF52DE]/18 to-[#FF9500]/16',
  },
  {
    id: 'anesthetist',
    label: 'ICU Ace',
    role: 'Anesthesia',
    tagline: 'Airway, vitals & ice-cold precision',
    src: avatarAnesthetistImg,
    accent: 'from-[#32ADE6]/22 to-[#0A84FF]/20',
  },
  {
    id: 'resident',
    label: 'Ward Chief',
    role: 'Internal Med',
    tagline: 'Connects every lab & system clue',
    src: avatarResidentImg,
    accent: 'from-[#34C759]/20 to-[#30B0C7]/20',
  },
  {
    id: 'pediatrician',
    label: 'Peds Hero',
    role: 'Pediatrician',
    tagline: 'Milestones, vaccines & neonate master',
    src: avatarPediatricianImg,
    accent: 'from-[#FF9500]/20 to-[#34C759]/18',
  },
];

export const BrandLogo: React.FC<{ size?: number; className?: string }> = ({
  size = 32,
  className = '',
}) => {
  const gradId = useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <defs>
        <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#0A84FF" />
          <stop offset="100%" stopColor="#0051D5" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="124" fill={`url(#${gradId})`} />
      <rect x="116" y="88" width="248" height="288" rx="34" fill="#FFFFFF" opacity="0.32" />
      <rect x="148" y="136" width="248" height="288" rx="34" fill="#FFFFFF" />
      <rect x="247" y="200" width="50" height="160" rx="14" fill="#0070F5" />
      <rect x="192" y="255" width="160" height="50" rx="14" fill="#0070F5" />
      <path
        d="M196 280 H232 L248 250 L268 312 L288 264 L302 280 H348"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="12"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const MedicalAvatar: React.FC<{
  avatarId: MedicalAvatarId;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}> = ({ avatarId, size = 'md', className = '' }) => {
  const [failed, setFailed] = useState(false);
  const avatar = MEDICAL_AVATARS.find((a) => a.id === avatarId) ?? MEDICAL_AVATARS[0];

  useEffect(() => {
    setFailed(false);
  }, [avatarId]);

  const dims =
    size === 'sm'
      ? 'h-9 w-9'
      : size === 'lg'
        ? 'h-16 w-16'
        : size === 'xl'
          ? 'h-20 w-20'
          : 'h-12 w-12';

  return (
    <div
      className={`relative overflow-hidden rounded-full bg-gradient-to-br ${avatar.accent} ring-2 ring-white/90 shadow-sm dark:ring-[#2C2C2E] shrink-0 ${dims} ${className}`}
    >
      {!failed ? (
        <img
          key={avatar.src}
          src={avatar.src}
          alt={`${avatar.label} — ${avatar.role}`}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-[#007AFF] dark:text-[#409CFF]">
          <Stethoscope className="h-1/2 w-1/2" />
        </div>
      )}
    </div>
  );
};
