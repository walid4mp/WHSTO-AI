'use client';
import dynamic from 'next/dynamic';
/** The renderer (math, highlighting) loads the first time an answer appears. */
export const Prose = dynamic(() => import('./markdown'), { ssr: false, loading: () => <span className="spinner" /> });
