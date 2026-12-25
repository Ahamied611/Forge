import { createContext, use } from 'react'

export interface Account { uid: string | null; setUid(uid: string | null): void; syncError: boolean; retry(): void }
export const AccountContext = createContext<Account | null>(null)
/** Null in the design preview, which has no accounts. */
export const useAccount = () => use(AccountContext)
