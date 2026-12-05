import { useState, type ReactNode } from 'react'
import InstitutionSidebar from './InstitutionSidebar'
import InstitutionTopbar from './InstitutionTopbar'
import ResponsiveSidebarLayout from './ResponsiveSidebarLayout'
import { InstitutionHeaderActionContext, type InstitutionHeaderAction } from './InstitutionHeaderActionContext'

export default function InstitutionLayout({ children }: { children: ReactNode }) {
    const [headerAction, setHeaderAction] = useState<InstitutionHeaderAction | null>(null)

    return (
        <ResponsiveSidebarLayout sidebarWidth={200} renderSidebar={props => <InstitutionSidebar {...props} />}>
            <InstitutionHeaderActionContext.Provider value={setHeaderAction}>
                <InstitutionTopbar action={headerAction} />
                <main style={{ marginTop: 56, flex: 1 }}>
                    {children}
                </main>
            </InstitutionHeaderActionContext.Provider>
        </ResponsiveSidebarLayout>
    )
}
