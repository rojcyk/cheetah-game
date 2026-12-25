import * as T from 'three'
import { clamp } from '../game/math.ts'
import { coat } from './forms.ts'
import { spineZ, type Gait } from './gallop.ts'

// The bones are siblings so their motion can be specified in one coordinate
// system, shared by the skin, the saddle and the four leg solvers.
export function bindSpine(parent: T.Group, geometry: T.BufferGeometry) {
  const mesh = new T.SkinnedMesh(geometry, coat)
  const names = Object.keys(spineZ) as (keyof typeof spineZ)[]
  const joints = { neck: new T.Bone(), shoulders: new T.Bone(), back: new T.Bone(), pelvis: new T.Bone() }
  const bones = names.map((name) => {
    const bone = joints[name]
    bone.name = name
    bone.position.z = spineZ[name]
    mesh.add(bone)
    return bone
  })
  const positions = geometry.getAttribute('position')
  const indices = new Uint16Array(positions.count * 4)
  const weights = new Float32Array(positions.count * 4)
  for (let i = 0; i < positions.count; i++) {
    const z = positions.getZ(i)
    let left = 0
    while (left < bones.length - 2 && bones[left + 1]!.position.z < z) left++
    const start = bones[left]!.position.z,
      end = bones[left + 1]!.position.z
    const weight = clamp((z - start) / (end - start), 0, 1)
    indices[i * 4] = left
    indices[i * 4 + 1] = left + 1
    weights[i * 4] = 1 - weight
    weights[i * 4 + 1] = weight
  }
  geometry.setAttribute('skinIndex', new T.BufferAttribute(indices, 4))
  geometry.setAttribute('skinWeight', new T.BufferAttribute(weights, 4))
  mesh.castShadow = mesh.receiveShadow = true
  parent.add(mesh)
  mesh.bind(new T.Skeleton(bones))
  return {
    ...joints,
    pose(gait: Gait) {
      for (const name of names) {
        const { y, z, pitch } = gait.spine[name]
        const bone = joints[name]
        bone.position.set(0, y, z)
        bone.rotation.x = pitch
      }
    },
  }
}
