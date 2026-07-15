"use client"

import { useEffect, useRef, useState } from "react"
import * as THREE from "three"
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js"
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js"
import { MTLLoader } from "three/examples/jsm/loaders/MTLLoader.js"
import { doc, onSnapshot } from "firebase/firestore"
import { db } from "@/lib/firebase"

export type MascotMood = 'idle' | 'dance' | 'jump' | 'wave' | 'spin' | 'walk'

interface Mascot3DProps {
  mascotMood: MascotMood
  isDraggingMascot: boolean
  isSearching: boolean
}

export default function Mascot3D({ mascotMood, isDraggingMascot, isSearching }: Mascot3DProps) {
  const mascotCanvasRef = useRef<HTMLCanvasElement>(null)
  const mousePosRef = useRef({ x: 0, y: 0 })

  // Props를 Ref에 즉시 바인딩하여 3D 렌더 루프 재생성이 일어나지 않도록 함 (부드러운 애니메이션 핵심)
  const moodRef = useRef<MascotMood>(mascotMood)
  const isDraggingRef = useRef<boolean>(isDraggingMascot)

  useEffect(() => {
    moodRef.current = mascotMood
  }, [mascotMood])

  useEffect(() => {
    isDraggingRef.current = isDraggingMascot
  }, [isDraggingMascot])

  // 3D Mascot Calibration State (Synced from Firestore)
  const [debugRotX, setDebugRotXState] = useState(1.57)
  const [debugRotY, setDebugRotYState] = useState(0.0)
  const [debugRotZ, setDebugRotZState] = useState(3.14)
  const [debugScale, setDebugScaleState] = useState(1.0)
  const [debugOffsetY, setDebugOffsetYState] = useState(0.1)

  // 1. Fetch and subscribe to 3D Mascot Calibration settings from Firestore
  useEffect(() => {
    const docRef = doc(db, 'SystemConfig', 'Mascot')
    const unsubscribe = onSnapshot(docRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data()
        const rotX = data.rotX ?? 1.57
        const rotY = data.rotY ?? 0.0
        const rotZ = data.rotZ ?? 3.14
        const scale = data.scale ?? 1.0
        const offsetY = data.offsetY ?? 0.1

        setDebugRotXState(rotX)
        setDebugRotYState(rotY)
        setDebugRotZState(rotZ)
        setDebugScaleState(scale)
        setDebugOffsetYState(offsetY)

        if (typeof window !== 'undefined') {
          (window as any).debugRotX = rotX;
          (window as any).debugRotY = rotY;
          (window as any).debugRotZ = rotZ;
          (window as any).debugScale = scale;
          (window as any).debugOffsetY = offsetY;
        }
      }
    }, (error) => {
      console.warn("마스코트 원격 설정 조회 실패 (오프라인 폴백):", error)
    })
    return () => unsubscribe()
  }, [])

  // 2. Capture mouse move to make the 3D mascot look at the cursor without re-rendering the scene
  useEffect(() => {
    const handleMove = (e: MouseEvent) => {
      if (typeof window === 'undefined') return
      mousePosRef.current = {
        x: (e.clientX / window.innerWidth) * 2 - 1,
        y: -(e.clientY / window.innerHeight) * 2 + 1
      }
    }
    window.addEventListener('mousemove', handleMove)
    return () => window.removeEventListener('mousemove', handleMove)
  }, [])

  // 3. WebGL Rendering Loop (초기 1회만 세팅)
  useEffect(() => {
    const canvas = mascotCanvasRef.current
    if (!canvas) return

    if (typeof window !== 'undefined') {
      (window as any).debugRotX = (window as any).debugRotX ?? 1.57;
      (window as any).debugRotY = (window as any).debugRotY ?? 0.0;
      (window as any).debugRotZ = (window as any).debugRotZ ?? 3.14;
      (window as any).debugScale = (window as any).debugScale ?? 1.0;
      (window as any).debugOffsetY = (window as any).debugOffsetY ?? 0.1;
    }

    // Scene & Camera
    const scene = new THREE.Scene()
    // Near 클리핑 평면을 0.01로 대폭 확장하고, 카메라 거리를 4.4로 뒤로 물려 잘림 현상 완벽 방어!
    const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 100)
    camera.position.set(0, -0.22, 4.4)
    camera.lookAt(0, 0, 0)

    // WebGL Renderer
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
    renderer.setSize(150, 150)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setClearColor(0x000000, 0)

    // Volumetric Lights
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.95)
    scene.add(ambientLight)

    const mainLight = new THREE.DirectionalLight(0xffffff, 1.2)
    mainLight.position.set(3, 5, 3)
    scene.add(mainLight)

    // Volumetric Contact Shadows
    const createShadowTexture = () => {
      const shadowCanvas = document.createElement('canvas')
      shadowCanvas.width = 64
      shadowCanvas.height = 64
      const ctx = shadowCanvas.getContext('2d')
      if (ctx) {
        const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 30)
        gradient.addColorStop(0, 'rgba(0, 0, 0, 0.45)')
        gradient.addColorStop(0.3, 'rgba(0, 0, 0, 0.25)')
        gradient.addColorStop(1, 'rgba(0, 0, 0, 0)')
        ctx.fillStyle = gradient
        ctx.fillRect(0, 0, 64, 64)
      }
      return new THREE.CanvasTexture(shadowCanvas)
    }

    const shadowGeom = new THREE.PlaneGeometry(1.35, 1.35)
    const shadowMat = new THREE.MeshBasicMaterial({
      map: createShadowTexture(),
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    })
    const shadowMesh = new THREE.Mesh(shadowGeom, shadowMat)
    shadowMesh.rotation.x = -Math.PI / 2
    shadowMesh.position.set(0, -0.92, 0)
    scene.add(shadowMesh)

    // Flat Multi-View Billboard Stacks (Fallback)
    const fallbackGroup = new THREE.Group()
    const textureLoader = new THREE.TextureLoader()

    const createMascotMat = (url: string, initialOpacity = 0.0) => {
      const mat = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: initialOpacity,
        depthWrite: false,
        alphaTest: 0.05,
        side: THREE.DoubleSide,
      })
      // cobil_mascot.png 실제 리소스로 바인딩하여 2D 폴백이 깨지지 않게 보장
      textureLoader.load('/cobil_mascot.png', (t) => {
        t.colorSpace = THREE.SRGBColorSpace
        mat.map = t
        mat.needsUpdate = true
      })
      return mat
    }

    const matFront = createMascotMat('/cobil_mascot.png', 1.0)
    const matBack = createMascotMat('/cobil_mascot.png', 0.0)
    const matSide = createMascotMat('/cobil_mascot.png', 0.0)
    const matTop = createMascotMat('/cobil_mascot.png', 0.0)
    const matBottom = createMascotMat('/cobil_mascot.png', 0.0)

    const geom = new THREE.PlaneGeometry(2.35, 2.35)

    const meshFront = new THREE.Mesh(geom, matFront)
    meshFront.position.set(0, 0.08, 0)
    fallbackGroup.add(meshFront)

    const meshBack = new THREE.Mesh(geom, matBack)
    meshBack.position.set(0, 0.08, 0)
    fallbackGroup.add(meshBack)

    const meshSide = new THREE.Mesh(geom, matSide)
    meshSide.position.set(0, 0.08, 0)
    fallbackGroup.add(meshSide)

    const meshTop = new THREE.Mesh(geom, matTop)
    meshTop.position.set(0, 0.08, 0)
    fallbackGroup.add(meshTop)

    const meshBottom = new THREE.Mesh(geom, matBottom)
    meshBottom.position.set(0, 0.08, 0)
    fallbackGroup.add(meshBottom)

    const mascotGroup = new THREE.Group()
    mascotGroup.add(fallbackGroup)

    // Canaan Dog OBJ/MTL Loader 복구
    let loadedModel: THREE.Group | null = null
    const mtlLoader = new MTLLoader()
    mtlLoader.setPath('/dog/')

    mtlLoader.load(
      '13466_Canaan_Dog_v1_L3.mtl',
      (materials) => {
        materials.preload()
        const objLoader = new OBJLoader()
        objLoader.setMaterials(materials)
        objLoader.setPath('/dog/')

        objLoader.load(
          '13466_Canaan_Dog_v1_L3.obj',
          (obj) => {
            fallbackGroup.visible = false

            obj.rotation.x = (window as any).debugRotX ?? (Math.PI / 2)
            obj.rotation.y = (window as any).debugRotY ?? 0
            obj.rotation.z = (window as any).debugRotZ ?? Math.PI

            const box = new THREE.Box3().setFromObject(obj)
            const size = box.getSize(new THREE.Vector3())
            const maxDim = Math.max(size.x, size.y, size.z)
            
            let targetScale = 1.8 / maxDim
            if (targetScale < 0.0001 || targetScale > 100) {
              targetScale = 0.015
            }
            obj.scale.set(targetScale, targetScale, targetScale)
            obj.userData.baseScale = targetScale

            const center = box.getCenter(new THREE.Vector3())
            const defaultOffsetY = -center.y * targetScale
            obj.userData.defaultOffsetY = defaultOffsetY
            
            obj.position.set(
              -center.x * targetScale,
              defaultOffsetY + 0.1,
              -center.z * targetScale
            )

            loadedModel = obj as unknown as THREE.Group

            obj.traverse((child: any) => {
              if (child.isMesh) {
                child.castShadow = true
                child.receiveShadow = true
                
                if (!child.material || child.material.opacity === 0 || (child.material.color && child.material.color.getHex() === 0x000000)) {
                  child.material = new THREE.MeshStandardMaterial({
                    color: 0xdfab7a,
                    roughness: 0.85,
                    metalness: 0.05,
                    side: THREE.DoubleSide
                  })
                } else {
                  child.material.roughness = 0.85
                  child.material.metalness = 0.05
                  child.material.side = THREE.DoubleSide
                  if (child.material.map) {
                    child.material.map.colorSpace = THREE.SRGBColorSpace
                  }
                }
              }
            })

            mascotGroup.add(obj)
          },
          undefined,
          (err) => console.error('3D OBJ 로드 실패:', err)
        )
      },
      undefined,
      (err) => console.error('3D MTL 로드 실패:', err)
    )

    scene.add(mascotGroup)

    // Physics State & Elastic Loop
    let animId: number
    const clock = new THREE.Clock()

    let targetScaleX = 1
    let targetScaleY = 1
    let scaleX = 1
    let scaleY = 1
    let velX = 0
    let velY = 0
    let virtualYaw = 0
    let virtualPitch = 0
    const stiffness = 160
    const damping = 12

    const animate = () => {
      animId = requestAnimationFrame(animate)
      const elapsedTime = clock.getElapsedTime()
      // 오일러 적분 폭발을 막기 위해 delta 타임 상한을 극단적으로 0.02초(50fps)로 한계 설정함
      const delta = Math.min(clock.getDelta(), 0.02)

      const isDragging = isDraggingRef.current
      const currentMood = moodRef.current

      if (!isDragging) {
        const targetVirtualYaw = mousePosRef.current.x * Math.PI * 0.85
        const targetVirtualPitch = -mousePosRef.current.y * Math.PI * 0.4
        
        virtualYaw += (targetVirtualYaw - virtualYaw) * 0.08
        virtualPitch += (targetVirtualPitch - virtualPitch) * 0.08

        mascotGroup.rotation.y = virtualYaw * 0.12
        mascotGroup.rotation.x = virtualPitch * 0.08
        mascotGroup.rotation.z = virtualYaw * -0.05
        mascotGroup.position.x = virtualYaw * 0.22

        let targetFront = 0
        let targetBack = 0
        let targetSide = 0
        let targetTop = 0
        let targetBottom = 0

        if (virtualPitch > 0.45) {
          targetTop = 1.0
        } else if (virtualPitch < -0.45) {
          targetBottom = 1.0
        } else {
          const absYaw = Math.abs(virtualYaw)
          if (absYaw < 0.35) {
            targetFront = 1.0
          } else if (absYaw >= 0.35 && absYaw < 1.05) {
            targetSide = 1.0
            meshSide.scale.x = virtualYaw < 0 ? -1 : 1
          } else {
            targetBack = 1.0
          }
        }

        matFront.opacity += (targetFront - matFront.opacity) * 0.18
        matBack.opacity += (targetBack - matBack.opacity) * 0.18
        matSide.opacity += (targetSide - matSide.opacity) * 0.18
        matTop.opacity += (targetTop - matTop.opacity) * 0.18
        matBottom.opacity += (targetBottom - matBottom.opacity) * 0.18

        targetScaleX = 1
        targetScaleY = 1

        switch (currentMood) {
          case 'idle':
            mascotGroup.position.y = Math.sin(elapsedTime * 1.6) * 0.12 + 0.1
            targetScaleY = 1 + Math.sin(elapsedTime * 1.6) * 0.02
            targetScaleX = 1 - Math.sin(elapsedTime * 1.6) * 0.015
            break
          case 'dance':
            mascotGroup.position.y = Math.sin(elapsedTime * 4.8) * 0.06 + 0.1
            mascotGroup.rotation.z = Math.sin(elapsedTime * 4.8) * 0.09
            targetScaleX = 1 + Math.sin(elapsedTime * 4.8) * 0.04
            targetScaleY = 1 - Math.sin(elapsedTime * 4.8) * 0.02
            break
          case 'jump':
            const jumpProgress = Math.sin(elapsedTime * 6.5)
            mascotGroup.position.y = Math.max(0, jumpProgress) * 0.65 + 0.1
            if (jumpProgress < 0) {
              targetScaleY = 0.88
              targetScaleX = 1.08
            } else {
              targetScaleY = 1.08
              targetScaleX = 0.94
            }
            break
          case 'walk':
            const walkFreq = 8.5
            const walkCycle = elapsedTime * walkFreq
            mascotGroup.position.y = Math.abs(Math.sin(walkCycle)) * 0.16 + 0.1
            mascotGroup.rotation.z = Math.sin(walkCycle) * 0.16
            mascotGroup.rotation.x = Math.cos(walkCycle * 2) * 0.05 + (virtualPitch * 0.08)
            mascotGroup.rotation.y = Math.sin(walkCycle) * 0.08 + (virtualYaw * 0.12)
            targetScaleX = 1 + Math.sin(walkCycle * 2) * 0.05
            targetScaleY = 1 - Math.sin(walkCycle * 2) * 0.04
            break
          case 'wave':
            mascotGroup.position.y = Math.sin(elapsedTime * 2.2) * 0.08 + 0.1
            mascotGroup.rotation.z = Math.sin(elapsedTime * 2.2) * 0.05
            break
          case 'spin':
            mascotGroup.rotation.y = elapsedTime * 6.2
            mascotGroup.position.y = Math.sin(elapsedTime * 3.1) * 0.1 + 0.1
            break
        }

        const substeps = 8
        const subDelta = delta / substeps
        for (let i = 0; i < substeps; i++) {
          const forceX = (targetScaleX - scaleX) * stiffness
          const forceY = (targetScaleY - scaleY) * stiffness
          velX += (forceX - velX * damping) * subDelta
          velY += (forceY - velY * damping) * subDelta
          scaleX += velX * subDelta
          scaleY += velY * subDelta
        }

        // NaN 예외 보호 장치
        if (isNaN(scaleX) || !isFinite(scaleX)) scaleX = 1
        if (isNaN(scaleY) || !isFinite(scaleY)) scaleY = 1

        scaleX = Math.max(0.5, Math.min(1.8, scaleX))
        scaleY = Math.max(0.5, Math.min(1.8, scaleY))
        
        if (scaleX === 0.5 || scaleX === 1.8) velX = 0
        if (scaleY === 0.5 || scaleY === 1.8) velY = 0

        if (fallbackGroup.visible) {
          fallbackGroup.scale.set(scaleX, scaleY, 1)
        }
        if (loadedModel) {
          const baseScale = (loadedModel as any).userData.baseScale || 0.015;
          const dScale = (window as any).debugScale ?? 1.0;
          // Z축 스케일도 균등 보간(scaleX)하여 비균등 메쉬 왜곡 및 다리 잘림 완전 방어!
          (loadedModel as THREE.Group).scale.set(scaleX * baseScale * dScale, scaleY * baseScale * dScale, scaleX * baseScale * dScale)

          loadedModel.rotation.x = (window as any).debugRotX ?? (Math.PI / 2)
          loadedModel.rotation.y = (window as any).debugRotY ?? 0
          loadedModel.rotation.z = (window as any).debugRotZ ?? Math.PI
          
          const defaultOffsetY = (loadedModel as any).userData.defaultOffsetY ?? 0
          const baseOffsetY = (window as any).debugOffsetY ?? 0.1
          loadedModel.position.y = defaultOffsetY + baseOffsetY
        }

        const heightFactor = Math.max(0, mascotGroup.position.y - 0.1)
        shadowMat.opacity = Math.max(0, 0.45 - heightFactor * 0.5)
        shadowMesh.scale.set(1 + heightFactor * 0.35, 1 + heightFactor * 0.35, 1)

      } else {
        mascotGroup.rotation.set(0, 0, 0)
        mascotGroup.position.set(0, 0.1, 0)
        shadowMat.opacity = 0.22
        
        scaleX = 1.15
        scaleY = 0.92
        if (fallbackGroup.visible) {
          fallbackGroup.scale.set(scaleX, scaleY, 1)
        }
        if (loadedModel) {
          const baseScale = (loadedModel as any).userData.baseScale || 0.015;
          (loadedModel as THREE.Group).scale.set(scaleX * baseScale, scaleY * baseScale, scaleX * baseScale)
          
          const defaultOffsetY = (loadedModel as any).userData.defaultOffsetY ?? 0
          const baseOffsetY = (window as any).debugOffsetY ?? 0.1
          loadedModel.position.y = defaultOffsetY + baseOffsetY
        }
      }

      renderer.render(scene, camera)
    }

    animate()

    // Clean up Three.js objects to prevent Memory Leaks
    return () => {
      cancelAnimationFrame(animId)
      renderer.dispose()
      shadowMat.dispose()
      shadowGeom.dispose()
      matFront.dispose()
      matBack.dispose()
      matSide.dispose()
      matTop.dispose()
      matBottom.dispose()
      geom.dispose()
      scene.clear()
    }
  }, [])

  return (
    <canvas 
      ref={mascotCanvasRef}
      data-mood={mascotMood}
      data-dragging={isDraggingMascot ? 'true' : 'false'}
      className="w-[150px] h-[150px] cursor-grab active:cursor-grabbing outline-none"
    />
  )
}
