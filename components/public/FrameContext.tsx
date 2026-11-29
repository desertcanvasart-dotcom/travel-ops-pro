'use client'
// What a public page inside SiteFrame may need from the company's frame —
// the privacy page for the consent box, the name and phone for the
// thank-you screen. Provided by the page's server layout.
import { createContext, useContext, type ReactNode } from 'react'

export interface FrameInfo {
  name: string
  phone: string
  privacyUrl: string
  /** The privacy policy in full, for the consent box (may be ''). */
  privacyText: string
}

const Ctx = createContext<FrameInfo>({ name: '', phone: '', privacyUrl: '', privacyText: '' })

export function FrameInfoProvider({ value, children }: { value: FrameInfo; children: ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useFrameInfo = () => useContext(Ctx)
