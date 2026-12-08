import React from 'react';
import { LucideIcon } from 'lucide-react';
import { cn } from '../lib/utils';

export interface PageHeroBannerProps {
  icon: LucideIcon;
  badge: string;
  title: string;
  description: React.ReactNode;
  rightContent?: React.ReactNode;
  className?: string;
}

export default function PageHeroBanner({
  icon: Icon,
  badge,
  title,
  description,
  rightContent,
  className
}: PageHeroBannerProps) {
  return (
    <div
      className={cn(
        'flex flex-col xl:flex-row xl:items-center justify-between gap-5 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white p-6 rounded-3xl shadow-xl relative overflow-hidden animate-in fade-in duration-300',
        className
      )}
    >
      <div className="absolute right-0 top-0 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute -left-16 -bottom-16 w-64 h-64 bg-indigo-400/5 rounded-full blur-3xl pointer-events-none" />

      <div className="flex items-center gap-4 relative z-10 min-w-0">
        <div className="w-14 h-14 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-300 shadow-inner shrink-0">
          <Icon className="w-7 h-7" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-400/30 uppercase tracking-wider">
              {badge}
            </span>
          </div>
          <h1 className="text-2xl font-black text-white mt-1 tracking-tight leading-tight">
            {title}
          </h1>
          <p className="text-xs text-indigo-100/80 mt-1 max-w-2xl leading-relaxed">
            {description}
          </p>
        </div>
      </div>

      {rightContent && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 relative z-10 shrink-0">
          {rightContent}
        </div>
      )}
    </div>
  );
}
