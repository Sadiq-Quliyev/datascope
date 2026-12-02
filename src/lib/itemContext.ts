import { createContext, useContext } from 'react';

/** Kartdan elanın ətraflı pəncərəsini açmaq üçün (App səviyyəsində təqdim olunur). */
export const OpenItemContext = createContext<((id: string) => void) | null>(null);

export const useOpenItem = () => useContext(OpenItemContext);
