import logo from '../assets/yatra-logo.png'

// Yatra Pulse logo (plane in a rounded frame), shown on a white tile so the blue reads on the dark theme.
export default function BrandMark({ className = 'h-10 w-10' }) {
  return (
    <span className={`block shrink-0 overflow-hidden rounded-xl bg-white ring-1 ring-white/40 ${className}`}>
      <img src={logo} alt="" aria-hidden="true" className="h-full w-full object-contain" draggable="false" />
    </span>
  )
}
