import { createContext } from 'react'

export type InstitutionHeaderAction = {
    label: string
    onClick: () => void
}

export const InstitutionHeaderActionContext = createContext<
    (action: InstitutionHeaderAction | null) => void
>(() => undefined)
