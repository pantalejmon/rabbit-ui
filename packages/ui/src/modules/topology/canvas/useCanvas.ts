import { createContext, useContext } from 'react';
import type { CanvasContextValue } from './canvas-context.dto';
export const CanvasContext = createContext<CanvasContextValue | null>(null);

export function useCanvas(): CanvasContextValue {
  const contextValue = useContext(CanvasContext);
  if (!contextValue) {
    throw new Error('useCanvas used outside CanvasContext');
  }
  return contextValue;
}
