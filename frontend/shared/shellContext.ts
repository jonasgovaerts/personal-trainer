import { createContext, type ReactNode } from 'react'

/**
 * The account button the shell wants shown next to a page's large title on
 * phones (where there is no sidebar), as Health shows the profile picture.
 */
export const AccountSlot = createContext<ReactNode>(null)
