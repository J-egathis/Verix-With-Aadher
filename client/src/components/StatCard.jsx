import React from 'react';

export const StatCard = ({ title, value, subtext, icon: Icon, color = 'blue', alert = false }) => {
  const colorMap = {
    blue: {
      cardBg: 'bg-white border-slate-200/80',
      titleColor: 'text-verix-muted',
      valueColor: 'text-verix-text',
      subtextColor: 'text-verix-muted',
      bg: 'bg-blue-50',
      text: 'text-blue-600',
      border: 'border-blue-100',
      ring: 'group-hover:border-blue-300'
    },
    green: {
      cardBg: 'bg-white border-slate-200/80',
      titleColor: 'text-verix-muted',
      valueColor: 'text-verix-text',
      subtextColor: 'text-verix-muted',
      bg: 'bg-emerald-50',
      text: 'text-emerald-600',
      border: 'border-emerald-100',
      ring: 'group-hover:border-emerald-300'
    },
    red: {
      cardBg: 'bg-red-50/40 border-red-200/90',
      titleColor: 'text-red-700',
      valueColor: 'text-red-600',
      subtextColor: 'text-red-600/90 font-medium',
      bg: 'bg-red-500 shadow-xs',
      text: 'text-white',
      border: 'border-red-400',
      ring: 'group-hover:border-red-400'
    },
    navy: {
      cardBg: 'bg-white border-slate-200/80',
      titleColor: 'text-verix-muted',
      valueColor: 'text-verix-text',
      subtextColor: 'text-verix-muted',
      bg: 'bg-slate-100',
      text: 'text-verix-navy',
      border: 'border-slate-200',
      ring: 'group-hover:border-slate-400'
    },
    amber: {
      cardBg: 'bg-white border-slate-200/80',
      titleColor: 'text-verix-muted',
      valueColor: 'text-verix-text',
      subtextColor: 'text-verix-muted',
      bg: 'bg-amber-50',
      text: 'text-amber-600',
      border: 'border-amber-100',
      ring: 'group-hover:border-amber-300'
    },
    gold: {
      cardBg:
        'bg-gradient-to-br from-[#FFFDF5] via-[#FEF3C7]/45 to-[#FDE68A]/35 border-amber-300/90',
      titleColor: 'text-[#92400E]',
      valueColor: 'text-[#78350F]',
      subtextColor: 'text-[#92400E]/90 font-medium',
      bg: 'bg-gradient-to-br from-[#FACC15] via-[#F59E0B] to-[#D97706] shadow-xs',
      text: 'text-white',
      border: 'border-amber-400',
      ring: 'group-hover:border-amber-500'
    },
    emerald: {
      cardBg:
        'bg-gradient-to-br from-[#F4FDF8] via-[#DCFCE7]/45 to-[#A7F3D0]/30 border-emerald-300/90',
      titleColor: 'text-emerald-800',
      valueColor: 'text-emerald-950',
      subtextColor: 'text-emerald-800/90 font-medium',
      bg: 'bg-gradient-to-br from-emerald-500 via-emerald-600 to-teal-600 shadow-xs',
      text: 'text-white',
      border: 'border-emerald-400',
      ring: 'group-hover:border-emerald-500'
    }
  };

  const scheme = colorMap[color] || colorMap.blue;

  return (
    <div
      className={`group relative h-full flex flex-col justify-between rounded-2xl border p-4 sm:p-5 transition-all duration-200 hover:shadow-md ${
        alert && color !== 'gold' ? 'border-red-300 bg-red-50/40' : scheme.cardBg
      } ${scheme.ring}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 pr-1">
          <p
            className={`text-[11px] font-bold tracking-wider uppercase leading-snug min-h-[28px] ${scheme.titleColor}`}
          >
            {title}
          </p>
          <p className={`text-2xl sm:text-3xl font-extrabold tracking-tight mt-1 ${scheme.valueColor}`}>
            {value}
          </p>
        </div>
        <div
          className={`p-2.5 rounded-xl border shrink-0 flex items-center justify-center ${scheme.bg} ${scheme.text} ${scheme.border}`}
        >
          {Icon && <Icon className="w-5 h-5" />}
        </div>
      </div>
      {subtext && (
        <div
          className={`mt-3 pt-2 border-t ${
            color === 'gold'
              ? 'border-amber-200/70'
              : color === 'emerald'
              ? 'border-emerald-200/70'
              : color === 'red'
              ? 'border-red-200/70'
              : 'border-slate-100'
          } flex items-center text-xs leading-snug ${scheme.subtextColor}`}
        >
          <span>{subtext}</span>
        </div>
      )}
    </div>
  );
};
