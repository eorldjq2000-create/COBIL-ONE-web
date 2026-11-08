import { useState } from 'react';
import { AiTokenPackage, DEFAULT_AI_TOKEN_PACKAGES } from './packageData';

export function useAiTokenPackages() {
  const [aiTokenPackages] = useState<AiTokenPackage[]>(DEFAULT_AI_TOKEN_PACKAGES);
  return aiTokenPackages;
}
