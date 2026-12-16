import React from 'react';
import { BlackHoleSimulation } from './BlackHoleSimulation';

interface LoginShowcasePanelProps {
  isLight: boolean;
  onExploreLive?: () => void;
}

export const LoginShowcasePanel: React.FC<LoginShowcasePanelProps> = () => {
  return <BlackHoleSimulation />;
};
