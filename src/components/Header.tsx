import React from 'react';
import type { UserRole, UserAccount } from '../types/index.ts';
import { ThriveLogo } from './ThriveLogo.tsx';
import { User, LogOut } from 'lucide-react';

interface PortalHeaderProps {
  currentRole: UserRole;
  onRoleChange: (role: 'student' | 'counsellor' | 'admin') => void;
  currentUser: UserAccount | null;
  demoMode: boolean;
  onSignOut: () => void;
  onGoToLanding: () => void;
}

const ROLE_LABEL: Record<string, string> = { student: 'Student', counsellor: 'Counsellor', admin: 'Administrator', dean: 'Administrator' };

export const Header: React.FC<PortalHeaderProps> = ({ currentRole, onRoleChange, currentUser, demoMode, onSignOut, onGoToLanding }) => (
  <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <div className="flex items-center justify-between h-16 gap-3">
        <div className="flex items-center gap-3">
          <button type="button" onClick={onGoToLanding} className="flex items-center gap-2" title="Home page">
            <ThriveLogo size="md" textColor="text-[#0B3B2C]" />
          </button>
          <span className="hidden md:inline text-xs text-slate-300">|</span>
          <span className="hidden md:inline text-xs font-medium text-slate-500">University well-being platform</span>
        </div>

        <div className="flex items-center gap-2 sm:gap-4">
          {demoMode && (
            <div className="hidden sm:flex items-center gap-2" title="Demo mode: switch between the demo accounts">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Demo</span>
              <div className="flex items-center p-1 bg-slate-100 rounded-lg border border-slate-200/80 text-xs">
                {(['student', 'counsellor', 'admin'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => onRoleChange(r)}
                    className={`px-3 py-1 rounded-md font-medium transition-colors ${
                      currentRole === r ? 'bg-[#0B3B2C] text-white font-semibold' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {r === 'admin' ? 'Admin' : ROLE_LABEL[r]}
                  </button>
                ))}
              </div>
            </div>
          )}

          {currentUser && (
            <div className="hidden lg:flex flex-col items-end leading-tight">
              <span className="text-xs font-semibold text-[#172033]">{currentUser.fullName}</span>
              <span className="text-[10px] text-slate-500">{ROLE_LABEL[currentUser.role]}</span>
            </div>
          )}

          <button
            type="button"
            onClick={onSignOut}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 hover:bg-slate-100 rounded-lg border border-slate-200"
          >
            <User className="w-3.5 h-3.5 text-slate-500" />
            <span className="hidden sm:inline">Sign out</span>
            <LogOut className="w-3 h-3 text-slate-400" />
          </button>
        </div>
      </div>
    </div>
  </header>
);
