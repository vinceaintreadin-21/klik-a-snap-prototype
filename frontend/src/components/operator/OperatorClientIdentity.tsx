import { useState } from 'react'

interface Props {
  name: string
  logoUrl?: string | null
}

export default function OperatorClientIdentity({ name, logoUrl }: Props) {
  const [logoFailed, setLogoFailed] = useState(false)
  const initials = name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'CL'

  return (
    <div className="flex min-w-0 items-center gap-2">
      {logoUrl && !logoFailed ? (
        <img
          src={logoUrl}
          alt=""
          onError={() => setLogoFailed(true)}
          className="size-8 shrink-0 rounded-full border border-purple-100 bg-white object-contain p-0.5"
        />
      ) : (
        <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-purple-100 text-[10px] font-bold text-purple-700">
          {initials}
        </span>
      )}
      <span className="min-w-0 truncate font-medium text-slate-900">{name}</span>
    </div>
  )
}
