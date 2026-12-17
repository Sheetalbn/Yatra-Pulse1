// Mounts the 3D "Pulse Pin" mascot (src/three/pulsePinScene.js) in a resizable box.
// (File name kept from the earlier robot so imports don't change; robotScene.js is no longer used.)
// Ref API: setDrag(px), react('save' | 'skip' | 'flip')
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { createPulsePinScene } from '../three/pulsePinScene.js'

const RobotStage = forwardRef(function RobotStage({ className = '' }, ref) {
  const wrap = useRef(null)
  const canvas = useRef(null)
  const api = useRef(null)
  const [ready, setReady] = useState(false)
  const [noWebGL, setNoWebGL] = useState(false)

  useEffect(() => {
    let scene
    try {
      scene = createPulsePinScene(canvas.current, wrap.current, { onReady: () => setReady(true) })
    } catch {
      setNoWebGL(true) // very old phones / WebGL switched off
      return undefined
    }
    api.current = scene
    return () => {
      api.current = null
      scene.dispose()
    }
  }, [])

  useImperativeHandle(ref, () => ({
    setDrag: (px) => api.current?.setDrag(px),
    react: (kind) => api.current?.react(kind),
  }), [])

  return (
    <div ref={wrap} className={`relative ${className}`}>
      <canvas ref={canvas} className="robot-canvas absolute inset-0 block h-full w-full" style={{ touchAction: 'pan-y' }} aria-hidden="true" />
      {!ready && !noWebGL && (
        <div className="robot-loader absolute left-1/2 top-1/2" role="status" aria-label="Loading the Pulse Pin" />
      )}
      {noWebGL && (
        <div className="absolute left-1/2 top-1/2 h-40 w-40 -translate-x-1/2 -translate-y-1/2 rounded-full brand-orb-lg" aria-hidden />
      )}
    </div>
  )
})

export default RobotStage
