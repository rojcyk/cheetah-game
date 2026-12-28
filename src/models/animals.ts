import * as T from 'three'
import { mix, smooth, type Point } from '../game/math.ts'
import { browseCycle } from '../game/browse.ts'
import { gallop as gallopWeight, pursuing } from '../game/pursuit.ts'
import { SipRipples } from '../render/sips.ts'
import { identify } from '../render/subjects.ts'
import { faded, range, shadowFade } from '../render/fade.ts'
import { slope } from '../game/passage.ts'
import { footing } from '../game/terrain.ts'
import type { Animal, Species } from '../game/wildlife.ts'
import { coat, Forms, matte, type Vec } from './forms.ts'
import { Sculpt, rig, sides, weights } from './sculpt.ts'
import { feedingPose, roar } from './wildlifeMotion.ts'
import { predatorFace } from './faces.ts'
import { crest, elephantHead, grazerHead, grazerNeck, heavyHead, trunk } from './herbivores.ts'
import {
  limb,
  ostrichBody,
  ostrichHead,
  ostrichNeck,
  predatorNeck,
  shapes,
  tail,
  torso,
} from './wildlifeArt.ts'

// Keep one shared bind pose per variant. Each animal needs only its own skeleton
// and one draw call, including the moving legs, head, tail and coat markings.
function design(species: Species, male: boolean, young: boolean) {
  const { hip, length: l, width: w, depth: h, hide, radius: r } = shapes[species]
  const bird = species === 'ostrich',
    elephant = species === 'elephant'
  const f = new Sculpt()
  const joints: { point: Vec; parent: number }[] = []
  const sections: { end: number; id: number; lower?: number }[] = []
  const joint = (point: Vec, parent = -1) => {
    joints.push({ point, parent })
    return joints.length - 1
  }
  const end = (id: number, lower?: number) => sections.push({ end: f.count, id, lower })
  let chin: { start: number; end: number; lining?: number; pivot: Vec; parent: number } | undefined
  const body = joint([0, 0, 0])
  if (bird) ostrichBody(f, male, young)
  else torso(f, species, male, young)
  end(body)

  const shoulder: Vec = [0, h * 0.23, -l * 0.66]
  const neck = joint(shoulder, body)
  f.at(shoulder)
  const offset = (v: Vec): Vec => [0, shoulder[1] + v[1], shoulder[2] + v[2]]
  if (species === 'gazelle' || species === 'zebra' || species === 'giraffe') {
    grazerNeck(f, species, hide)
    end(neck)
    const p = offset(crest[species])
    f.at(p, species === 'gazelle' ? 0.132 : species === 'giraffe' ? 0.218 : 0.202)
    const jaw = grazerHead(f, species, hide, male, young)
    chin = { ...jaw, pivot: [0, p[1] - 0.08, p[2] - 0.08], parent: 2 }
    end(joint(p, neck))
  } else if (elephant) {
    elephantHead(f, hide, male, young)
    end(neck)
    const p = offset([0, 0.199, -1.192])
    f.at(p)
    trunk(f, hide)
    end(joint(p, neck))
  } else if (bird) {
    ostrichNeck(f)
    end(neck)
    const p = offset([0, 1.173, -0.298])
    f.at(p)
    ostrichHead(f)
    end(joint(p, neck))
  } else if (species === 'lion' || species === 'hyena') {
    const lion = species === 'lion'
    predatorNeck(f, lion, male)
    end(neck)
    const p = offset([0, 0.165, lion && male ? -0.546 : -0.459])
    f.at(p, lion ? 1.078 : 0.851)
    const jaw = predatorFace(f, species, hide, young)
    if (lion) chin = { ...jaw, pivot: [0, p[1] - 0.075, p[2] - 0.071], parent: 2 }
    end(joint(p, neck))
  } else {
    chin = {
      ...heavyHead(f, species === 'rhino', hide, young),
      pivot: offset([0, -0.05, -0.52]),
      parent: neck,
    }
    end(neck)
    joint(shoulder, neck)
  }
  const base: Vec = [0, h * (species === 'hyena' || species === 'giraffe' ? 0.014 : 0.281), l * 0.928]
  const tip = joint(base, body)
  if (!bird) {
    f.at(base)
    tail(f, species)
    end(tip)
  }
  for (const s of sides)
    for (const d of sides) {
      if (bird && d > 0) continue
      const p: Vec = [s * w * (bird ? 0.419 : 0.628), 0, bird ? 0 : d * l * (d === 1 ? 0.637 : 0.596)]
      f.at(p)
      const knee = limb(f, species, s, d < 0)
      const upper = joint(p, body)
      const lower = joint([p[0], -0.537 * hip, p[2] + knee], upper)
      joint([p[0], -hip + 1.35 * r, p[2] + r * (d < 0 ? -0.295 : 0.183)], lower)
      end(upper, lower)
    }
  const legEnd = joints.length
  if (chin) joint(chin.pivot, chin.parent)
  const trunkRoot = joints[2]!.point
  if (elephant) {
    const lower = joint([0, trunkRoot[1] - 0.718, trunkRoot[2] - 0.217], 2)
    joint([0, trunkRoot[1] - 1.32, trunkRoot[2] - 0.31], lower)
  }
  let section = 0
  const geometry = weights(f.geometry(), (i, y) => {
    if (i === sections[section]!.end) section++
    const { id, lower } = sections[section]!
    if (chin && i >= chin.start && i < chin.end) return [legEnd]
    if (chin?.lining && i >= chin.end && i < chin.lining)
      return [chin.parent, legEnd, smooth(-0.005, -0.08, y - chin.pivot[1])]
    if (elephant && id === 2) {
      const d = trunkRoot[1] - y
      return d < 1.04 ? [2, legEnd, smooth(0.42, 0.98, d)] : [legEnd, legEnd + 1, smooth(1.05, 1.58, d)]
    }
    if (lower == null) return [id]
    if (y < -0.693 * hip) return [lower, lower + 1, smooth(-hip + r * 1.877, -hip + r * 0.839, y)]
    return [id, lower, smooth(-hip * 0.428, -hip * 0.642, y)]
  })
  return { geometry, joints, legEnd }
}
const designs = new Map<string, ReturnType<typeof design>>()

const modelKey = (a: Animal) => a.herd.species + (a.guardian ? '-young' : a.male ? '-m' : '-f')

// Let the camera orbit through a herd without filling the view with the
// inside of an animal. This near fade does not affect the shadow pass.
const marked = faded(coat, range.wildlife, 1.5)
const plain = faded(matte, range.wildlife, 1.5)
const shadow = shadowFade(range.wildlife)

// A single shared sprig rides the last trunk joint between pluck and bite.
function sprig() {
  const f = new Forms()
  for (let i = 0; i < 7; i++) {
    const r = i * 2.4
    f.oval(
      [Math.cos(r) * 0.18, Math.sin(r) * 0.18, 0],
      [0.29, 0.102, 0.073],
      i % 2 ? 0x7d9e27 : 0xb5c64c,
      0,
      [0.38, 0, r],
    )
  }
  return f.geometry()
}
const leaves = sprig()

class AnimalModel {
  readonly root = new T.Group()
  readonly skeleton: T.Skeleton
  readonly height: number
  private bones: T.Bone[]
  private readonly legEnd: number
  private bite?: T.Mesh
  constructor(a: Animal) {
    const { species } = a.herd
    const young = !!a.guardian
    const key = modelKey(a)
    let model = designs.get(key)
    if (!model) designs.set(key, (model = design(species, a.male && !young, young)))
    const { geometry, joints } = model
    this.legEnd = model.legEnd
    if (!geometry.boundingBox) geometry.computeBoundingBox()
    this.height = shapes[species].hip + geometry.boundingBox!.max.y
    const bones = joints.map(() => new T.Bone())
    for (let i = 0; i < joints.length; i++) {
      const { point, parent } = joints[i]!,
        bone = bones[i]!
      bone.position.set(...point)
      if (parent < 0) continue
      bone.position.sub(new T.Vector3(...joints[parent]!.point))
      bones[parent]!.add(bone)
    }
    this.bones = bones
    const skin = rig(this.root, geometry, geometry.hasAttribute('pattern') ? marked : plain, bones)
    identify(skin, young ? `baby ${species}` : species)
    skin.customDepthMaterial = shadow
    this.skeleton = skin.skeleton
    // Adjust the posed joints after binding. The legs still reach the ground
    // while the skull is rounder and the muzzle shorter than an adult's.
    if (young) {
      if (species === 'elephant') bones[1]!.scale.set(1.17, 1.04, 1)
      else if (species === 'buffalo' || species === 'rhino') bones[1]!.scale.set(1.21, 1.17, 1.03)
      else {
        const longNeck = species === 'giraffe' || species === 'ostrich'
        if (longNeck) bones[1]!.scale.y = species === 'ostrich' ? 0.6 : 0.83
        const width = species === 'ostrich' ? 1.64 : a.predator ? 1.38 : 1.25
        bones[2]!.scale.set(width, width / bones[1]!.scale.y, 0.7 + width * 0.29)
      }
    }
  }
  waterContact(species: Species, point: T.Vector3) {
    if (species === 'elephant') return this.bones[this.legEnd + 1]!.localToWorld(point.set(0, -0.613, -0.287))
    if (species === 'buffalo') return this.bones[1]!.localToWorld(point.set(0, -0.41, -1.29))
    return this.bones[2]!.localToWorld(point.set(0, -0.245, -0.67))
  }
  pose(a: Animal, t: number, underground: boolean) {
    const species = a.herd.species
    const { hip, depth } = shapes[species]
    const bird = species === 'ostrich',
      heavy = species === 'elephant' || species === 'rhino'
    const sway = t * 1.71 + a.phase,
      gait = smooth(0, 1.3, a.speed),
      speed = smooth(1.5, 5, a.speed)
    const play = a.play ? smooth(0.45, 2.45, a.speed) * smooth(0, 0.4, a.timer) : 0
    // Lighter youngsters bound through turns. Heavy calves keep a trotting gait.
    const gallop = Math.max(gallopWeight(a), heavy || bird || species === 'giraffe' ? 0 : play * 0.78)
    const body = this.bones[0]!,
      neck = this.bones[1]!,
      head = this.bones[2]!,
      tail = this.bones[3]!
    const feeding = a.action === 'graze' || a.action === 'drink'
    const lean = feeding ? a.headDown * (1 - gait) : 0
    const call = a.roarTime !== undefined && species === 'lion' ? roar(a.roarTime) : undefined
    const brace = call?.breath ?? 0
    const support = underground ? slope(a) : footing(a, a.yaw, shapes[species].length * 0.66 * a.scale)
    this.root.position.set(a.x, support.y, a.z)
    if (a.guardian) this.root.scale.set(a.scale * 1.08, a.scale * 0.96, a.scale * 0.91)
    else this.root.scale.setScalar(a.scale)
    this.root.rotation.set(support.pitch, a.yaw, 0, 'YXZ')
    body.position.y =
      mix(hip, depth * 1.013, a.lying) + 0.03 * gait * Math.cos(a.stride * 2) + 0.009 * Math.sin(sway)
    body.rotation.x = 0.062 * brace - (species === 'buffalo' || species === 'rhino' ? 0.062 : 0.025) * lean
    body.rotation.z = a.play ? a.play.direction * play * (heavy ? 0.055 : 0.13) : 0
    body.position.z = -0.071 * lean - 0.047 * brace
    if (gallop) {
      body.position.y += gallop * (0.03 + 0.055 * Math.sin(a.stride))
      body.rotation.x += 0.093 * gallop * Math.cos(a.stride)
    }
    // Upper, lower and foot triplets follow the four axial joints.
    // The hind legs pass outside the forelegs as the stride lengthens.
    for (let i = 4; i < this.legEnd; i += 3) {
      const leg = this.bones[i]!,
        knee = this.bones[i + 1]!
      const index = (i - 4) / 3,
        front = bird || index % 2 === 0
      const side = leg.position.x < 0 ? -1 : 1
      // Bring the left and right paws closer in phase during a bound,
      // keeping a slight lead on one side at full extension.
      const step =
        a.stride +
        ((front ? side : -side) < 0 ? Math.PI : 0) +
        (front ? 0 : 0.26 * speed) -
        (side < 0 ? 2.5 * gallop : 0)
      const lift = gait * Math.max(0, Math.cos(step))
      const flex = (front && !bird ? -1 : 1) * lift * (heavy ? 0.216 : 0.428 + speed * 0.227)
      const rest = -side * 0.055 * (front ? 1 : -1)
      leg.rotation.z = bird ? 0 : side * (front ? -1 : 1) * 0.072 * speed
      leg.rotation.x = mix(
        (0.32 + speed * 0.258 + 0.21 * gallop) * gait * Math.sin(step) - flex * 0.39 + rest * (1 - gait),
        front ? 0.878 : 0.788,
        a.lying,
      )
      // Stagger the front feet and shift weight forward without moving
      // the hips of the planted animal.
      leg.rotation.x += (front ? side * 0.126 * lean - 0.135 * brace : 0) - body.rotation.x
      leg.rotation.z += front ? side * (0.07 * lean + 0.08 * brace) : 0
      leg.position.y = lift * (0.061 + play * (front ? 0.084 : 0.048))
      knee.rotation.x = mix(flex, front ? 0.812 : -2.168, a.lying)
      this.bones[i + 2]!.rotation.x = -(leg.rotation.x + knee.rotation.x) * (1 - 0.47 * lift)
    }
    tail.rotation.z = mix(0.414 * Math.cos(sway), 0.91 + 0.05 * Math.sin(sway), a.lying)
    tail.rotation.x = species === 'gazelle' ? -0.276 - 0.161 * Math.sin(2.38 * sway) : -0.155 * speed
    tail.rotation.x -= play * 0.37
    neck.rotation.y = 0.178 * Math.sin(0.63 * sway)
    neck.rotation.x =
      0.056 * Math.sin(sway) * (1 - a.headDown) - a.headDown * (species === 'zebra' ? 1.901 : 2.009)
    head.rotation.x = 1.409 * a.headDown + 0.058 * Math.sin(sway * 0.77) * (1 - a.headDown)
    head.rotation.y = 0.157 * Math.sin(0.826 * sway)
    if (a.predator) {
      const focus = pursuing(a) ? gait : gallop
      neck.rotation.x -= focus * (0.2 + body.rotation.x)
      head.rotation.x += 0.13 * focus
      head.rotation.y *= 1 - focus
      neck.rotation.y *= 1 - focus
      tail.rotation.z *= 1 - 0.7 * gallop
    }
    if (a.action === 'sick' || a.action === 'recover') {
      const breath = Math.sin(a.phase)
      body.position.y += (0.012 + 0.014 * breath) * a.lying
      neck.rotation.x += 0.045 * breath * a.lying
      neck.rotation.y *= 1 - 0.85 * a.lying
      head.rotation.y *= 1 - 0.8 * a.lying
      head.rotation.x -= 0.22 * a.lying
    }
    if (species === 'giraffe') {
      neck.rotation.x = -0.14 + 0.145 * Math.sin(0.48 * sway)
      head.rotation.x = -0.367 * neck.rotation.x
    } else if (species === 'rhino' || species === 'buffalo') {
      neck.rotation.x = -0.19 - 0.793 * a.headDown
    } else if (bird) neck.rotation.x = 0.066 * Math.sin(sway) - 2.51 * a.headDown
    const jaw = this.bones[this.legEnd]
    feedingPose(a, neck, head, jaw, this.bones[this.legEnd + 1], support.y)
    if (a.bough && a.action === 'browse') {
      if (!this.bite) {
        this.bite = new T.Mesh(leaves, plain)
        this.bite.position.set(0, -0.61, -0.287)
        this.bones[this.legEnd + 1]!.add(this.bite)
      }
      const time = a.phase % browseCycle
      const amount = smooth(1.79, 2.01, time) * smooth(3.73, 3.2, time)
      this.bite.visible = amount > 0
      this.bite.scale.setScalar(amount)
    } else if (this.bite) this.bite.visible = false
    if (call && jaw) {
      neck.rotation.x += (0.27 - 0.64 * support.pitch) * brace
      neck.rotation.y *= 1 - 0.79 * brace
      head.rotation.x += 0.19 * call.gape + 0.036 * brace * Math.sin(16 * a.roarTime!)
      head.rotation.y *= 1 - 0.75 * brace
      jaw.rotation.x = -0.91 * call.gape
      tail.rotation.z += 0.23 * brace
    }
  }
}

export class Fauna {
  private models = new Map<Animal, AnimalModel>()
  private spare = new Map<string, AnimalModel[]>()
  private readonly visible = new Set<Animal>()
  private scene: T.Scene
  private underground: boolean
  private ripples?: SipRipples
  private readonly muzzle = new T.Vector3()
  constructor(scene: T.Scene, underground = false) {
    this.scene = scene
    this.underground = underground
  }
  standingHeight(a: Animal) {
    return (this.models.get(a)?.height ?? 0) * a.scale
  }
  private pool(a: Animal) {
    const key = modelKey(a)
    let pool = this.spare.get(key)
    if (!pool) this.spare.set(key, (pool = []))
    return pool
  }
  update(animals: Animal[], focus: Point, t: number) {
    const visible = this.visible
    visible.clear()
    const reach = range.wildlife.y + 7
    for (const a of animals) {
      const dx = a.x - focus.x,
        dz = a.z - focus.z
      if (dx * dx + dz * dz < reach * reach) visible.add(a)
    }
    for (const [a, model] of this.models) {
      if (visible.has(a)) continue
      this.models.delete(a)
      model.root.removeFromParent()
      // Keep a small reserve of each design. Bone textures are
      // private to a rig, unlike the species geometry and materials.
      const spare = this.pool(a)
      if (spare.length < (a.guardian ? 1 : a.male ? 2 : 4)) spare.push(model)
      else model.skeleton.dispose()
    }
    for (const a of visible) {
      let model = this.models.get(a)
      if (!model) {
        model = this.pool(a).pop() ?? new AnimalModel(a)
        this.models.set(a, model)
        this.scene.add(model.root)
      }
      model.pose(a, t, this.underground)
      if (a.action === 'drink' && a.herd.lake && a.headDown > 0.85) {
        this.ripples ??= new SipRipples()
        this.ripples.add(model.waterContact(a.herd.species, this.muzzle), a.herd.lake, a.phase)
      }
    }
    this.ripples?.flush(this.scene)
  }
}
