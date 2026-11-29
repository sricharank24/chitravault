import React from 'react';
import { Users, Clock, HeartPulse } from 'lucide-react';
import { twMerge } from 'tailwind-merge';
import { useLensAccess } from '../../utils/personaLens';

export type TabType = 'vault' | 'schedule' | 'emergency';

interface BottomNavProps {
  activeTab: TabType;
  onTabChange: (tab: TabType) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, onTabChange }) => {
  const { lens } = useLensAccess();
  const allTabs: { id: TabType; label: string; icon: React.ReactNode; isDanger?: boolean }[] = [
    { id: 'vault', label: 'Household', icon: <Users className="w-5 h-5" /> },
    { id: 'schedule', label: 'Schedule', icon: <Clock className="w-5 h-5" /> },
    { id: 'emergency', label: 'Emergency', icon: <HeartPulse className="w-5 h-5" />, isDanger: true },
  ];
  // The Trusted viewer has no Schedule: cadences carry no sharing flags, so there is nothing of theirs to show there.
  const tabs = lens === 'trusted' ? allTabs.filter((tab) => tab.id !== 'schedule') : allTabs;

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-30 bg-vault-card/90 border-t border-vault backdrop-blur-md pb-safe print:hidden">
      <div className="flex items-center justify-around max-w-md sm:max-w-lg mx-auto px-2 py-2">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => onTabChange(tab.id)}
              className={twMerge(
                'flex flex-col items-center gap-1 py-1 px-4 rounded-xl text-xs font-medium transition',
                tab.isDanger && !isActive && 'text-accent-crimson/80 font-semibold',
                tab.isDanger && isActive && 'bg-accent-crimson/10 text-accent-crimson font-semibold',
                !tab.isDanger && isActive && 'text-accent-cyan glow-cyan font-semibold',
                !tab.isDanger && !isActive && 'text-gray-500 hover:text-gray-200'
              )}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
