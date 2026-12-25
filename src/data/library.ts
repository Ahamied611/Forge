import { v5 } from 'uuid'
import type { Equipment, LoadConvention, Muscle } from '../domain/types.ts'

export const LIBRARY_NS = '7a1f0c52-54d5-4c0e-9a57-0f0a6e0f7e01'

export interface LibraryExercise {
  id: string
  slug: string
  name: string
  muscle: Muscle
  secondary_muscles: Muscle[]
  equipment: Equipment
  movement: 'push' | 'pull' | 'squat' | 'hinge' | 'lunge' | 'isolation' | 'core' | 'carry' | 'full_body'
  load_convention: LoadConvention
  tracking: 'reps' | 'time'
  aliases: string[]
  variation_of: string | null
  rep_min: number
  rep_max: number
  rest_seconds: number
}

type Row = [
  slug: string, name: string, muscle: Muscle, secondary: Muscle[], equipment: Equipment,
  movement: LibraryExercise['movement'], reps: [number, number], rest: number,
  opts?: { load?: LoadConvention; aliases?: string[]; of?: string; time?: true },
]

const DEFAULT_LOAD: Record<Equipment, LoadConvention> = {
  barbell: 'barbell_total', dumbbell: 'dumbbell_per_hand', cable: 'machine_displayed', machine: 'machine_displayed',
  bodyweight: 'bodyweight', kettlebell: 'dumbbell_combined', band: 'bodyweight', other: 'dumbbell_combined',
}

// Slugs feed the permanent exercise ids: never rename or reuse one.
const rows: Row[] = [
  // Chest
  ['bench-press', 'Bench Press', 'chest', ['triceps', 'shoulders'], 'barbell', 'push', [6, 10], 180, { aliases: ['flat bench', 'barbell bench press', 'bench'] }],
  ['incline-bench-press', 'Incline Bench Press', 'chest', ['shoulders', 'triceps'], 'barbell', 'push', [6, 10], 180, { of: 'bench-press', aliases: ['incline barbell press'] }],
  ['decline-bench-press', 'Decline Bench Press', 'chest', ['triceps'], 'barbell', 'push', [6, 10], 180, { of: 'bench-press' }],
  ['dumbbell-bench-press', 'Dumbbell Bench Press', 'chest', ['triceps', 'shoulders'], 'dumbbell', 'push', [8, 12], 150, { of: 'bench-press', aliases: ['db bench', 'db press'] }],
  ['incline-dumbbell-press', 'Incline Dumbbell Press', 'chest', ['shoulders', 'triceps'], 'dumbbell', 'push', [8, 12], 150, { of: 'dumbbell-bench-press', aliases: ['incline db press'] }],
  ['machine-chest-press', 'Machine Chest Press', 'chest', ['triceps', 'shoulders'], 'machine', 'push', [8, 12], 120, { aliases: ['chest press'] }],
  ['cable-fly', 'Cable Fly', 'chest', ['shoulders'], 'cable', 'isolation', [10, 15], 90, { aliases: ['cable crossover'] }],
  ['chest-fly-machine', 'Chest Fly Machine', 'chest', ['shoulders'], 'machine', 'isolation', [10, 15], 90, { aliases: ['pec deck', 'pec fly'] }],
  ['push-up', 'Push-Up', 'chest', ['triceps', 'shoulders'], 'bodyweight', 'push', [10, 20], 90, { aliases: ['press up', 'pushup'] }],
  ['chest-dip', 'Chest Dip', 'chest', ['triceps', 'shoulders'], 'bodyweight', 'push', [6, 12], 120, { aliases: ['dips'] }],
  // Back
  ['pull-up', 'Pull-Up', 'back', ['biceps', 'forearms'], 'bodyweight', 'pull', [5, 10], 150, { aliases: ['pullup', 'pull-ups'] }],
  ['chin-up', 'Chin-Up', 'back', ['biceps'], 'bodyweight', 'pull', [5, 10], 150, { of: 'pull-up', aliases: ['chinup'] }],
  ['lat-pulldown', 'Lat Pulldown', 'back', ['biceps'], 'cable', 'pull', [8, 12], 120, { aliases: ['pulldown'] }],
  ['barbell-row', 'Barbell Row', 'back', ['biceps', 'forearms'], 'barbell', 'pull', [6, 10], 150, { aliases: ['bent over row', 'bb row'] }],
  ['dumbbell-row', 'One-Arm Dumbbell Row', 'back', ['biceps'], 'dumbbell', 'pull', [8, 12], 120, { of: 'barbell-row', aliases: ['db row', 'dumbbell row'] }],
  ['seated-cable-row', 'Seated Cable Row', 'back', ['biceps'], 'cable', 'pull', [8, 12], 120, { aliases: ['cable row'] }],
  ['chest-supported-row', 'Chest-Supported Row', 'back', ['biceps', 'shoulders'], 'machine', 'pull', [8, 12], 120, { aliases: ['t-bar row', 'seal row'] }],
  ['deadlift', 'Deadlift', 'back', ['hamstrings', 'glutes', 'forearms'], 'barbell', 'hinge', [3, 6], 240, { aliases: ['conventional deadlift'] }],
  ['sumo-deadlift', 'Sumo Deadlift', 'back', ['glutes', 'quads', 'hamstrings'], 'barbell', 'hinge', [3, 6], 240, { of: 'deadlift' }],
  ['rack-pull', 'Rack Pull', 'back', ['glutes', 'forearms'], 'barbell', 'hinge', [4, 8], 180, { of: 'deadlift' }],
  ['straight-arm-pulldown', 'Straight-Arm Pulldown', 'back', ['abs'], 'cable', 'isolation', [10, 15], 90],
  ['back-extension', 'Back Extension', 'back', ['glutes', 'hamstrings'], 'bodyweight', 'hinge', [10, 15], 90, { aliases: ['hyperextension'] }],
  ['barbell-shrug', 'Barbell Shrug', 'back', ['forearms'], 'barbell', 'isolation', [8, 15], 90, { aliases: ['shrugs'] }],
  // Shoulders
  ['overhead-press', 'Overhead Press', 'shoulders', ['triceps'], 'barbell', 'push', [5, 8], 180, { aliases: ['ohp', 'military press', 'shoulder press'] }],
  ['dumbbell-shoulder-press', 'Dumbbell Shoulder Press', 'shoulders', ['triceps'], 'dumbbell', 'push', [8, 12], 120, { of: 'overhead-press', aliases: ['db shoulder press'] }],
  ['machine-shoulder-press', 'Machine Shoulder Press', 'shoulders', ['triceps'], 'machine', 'push', [8, 12], 120],
  ['arnold-press', 'Arnold Press', 'shoulders', ['triceps'], 'dumbbell', 'push', [8, 12], 120, { of: 'dumbbell-shoulder-press' }],
  ['lateral-raise', 'Lateral Raise', 'shoulders', [], 'dumbbell', 'isolation', [12, 20], 60, { aliases: ['lateral raises', 'side raise', 'side laterals'] }],
  ['cable-lateral-raise', 'Cable Lateral Raise', 'shoulders', [], 'cable', 'isolation', [12, 20], 60, { of: 'lateral-raise' }],
  ['rear-delt-fly', 'Rear Delt Fly', 'shoulders', ['back'], 'dumbbell', 'isolation', [12, 20], 60, { aliases: ['reverse fly'] }],
  ['face-pull', 'Face Pull', 'shoulders', ['back'], 'cable', 'isolation', [12, 20], 60, { aliases: ['face pulls'] }],
  ['upright-row', 'Upright Row', 'shoulders', ['back', 'biceps'], 'barbell', 'pull', [8, 15], 90],
  // Arms
  ['barbell-curl', 'Barbell Curl', 'biceps', ['forearms'], 'barbell', 'isolation', [8, 12], 90, { aliases: ['ez bar curl'] }],
  ['dumbbell-curl', 'Dumbbell Curl', 'biceps', ['forearms'], 'dumbbell', 'isolation', [8, 12], 90, { aliases: ['bicep curl'] }],
  ['incline-dumbbell-curl', 'Incline Dumbbell Curl', 'biceps', [], 'dumbbell', 'isolation', [8, 12], 90, { of: 'dumbbell-curl' }],
  ['hammer-curl', 'Hammer Curl', 'biceps', ['forearms'], 'dumbbell', 'isolation', [8, 12], 90],
  ['preacher-curl', 'Preacher Curl', 'biceps', [], 'barbell', 'isolation', [8, 12], 90],
  ['cable-curl', 'Cable Curl', 'biceps', ['forearms'], 'cable', 'isolation', [10, 15], 90],
  ['triceps-pushdown', 'Triceps Pushdown', 'triceps', [], 'cable', 'isolation', [10, 15], 90, { aliases: ['tricep pushdown', 'rope pushdown'] }],
  ['skull-crusher', 'Skull Crusher', 'triceps', [], 'barbell', 'isolation', [8, 12], 90, { aliases: ['skull crushers', 'lying triceps extension'] }],
  ['overhead-triceps-extension', 'Overhead Triceps Extension', 'triceps', [], 'cable', 'isolation', [10, 15], 90],
  ['close-grip-bench-press', 'Close-Grip Bench Press', 'triceps', ['chest', 'shoulders'], 'barbell', 'push', [6, 10], 150, { of: 'bench-press' }],
  ['triceps-dip', 'Triceps Dip', 'triceps', ['chest', 'shoulders'], 'bodyweight', 'push', [6, 12], 120, { of: 'chest-dip' }],
  // Forearms
  ['wrist-curl', 'Wrist Curl', 'forearms', [], 'dumbbell', 'isolation', [12, 20], 60],
  ['reverse-curl', 'Reverse Curl', 'forearms', ['biceps'], 'barbell', 'isolation', [10, 15], 60],
  ['farmers-carry', "Farmer's Carry", 'forearms', ['full_body', 'abs'], 'dumbbell', 'carry', [1, 1], 120, { time: true, aliases: ['farmers walk'] }],
  // Legs
  ['squat', 'Squat', 'quads', ['glutes', 'hamstrings'], 'barbell', 'squat', [5, 8], 240, { aliases: ['back squat', 'barbell squat', 'squats'] }],
  ['front-squat', 'Front Squat', 'quads', ['glutes', 'abs'], 'barbell', 'squat', [5, 8], 210, { of: 'squat' }],
  ['hack-squat', 'Hack Squat', 'quads', ['glutes'], 'machine', 'squat', [8, 12], 180],
  ['goblet-squat', 'Goblet Squat', 'quads', ['glutes'], 'dumbbell', 'squat', [8, 15], 120, { of: 'squat', load: 'dumbbell_combined' }],
  ['leg-press', 'Leg Press', 'quads', ['glutes', 'hamstrings'], 'machine', 'squat', [8, 12], 180],
  ['leg-extension', 'Leg Extension', 'quads', [], 'machine', 'isolation', [10, 15], 90],
  ['lunge', 'Dumbbell Lunge', 'quads', ['glutes', 'hamstrings'], 'dumbbell', 'lunge', [8, 12], 120, { aliases: ['lunges', 'walking lunge'] }],
  ['bulgarian-split-squat', 'Bulgarian Split Squat', 'quads', ['glutes'], 'dumbbell', 'lunge', [8, 12], 120],
  ['step-up', 'Step-Up', 'quads', ['glutes'], 'dumbbell', 'lunge', [8, 12], 90],
  ['romanian-deadlift', 'Romanian Deadlift', 'hamstrings', ['glutes', 'back'], 'barbell', 'hinge', [6, 10], 180, { aliases: ['rdl'] }],
  ['dumbbell-romanian-deadlift', 'Dumbbell Romanian Deadlift', 'hamstrings', ['glutes', 'back'], 'dumbbell', 'hinge', [8, 12], 150, { of: 'romanian-deadlift', aliases: ['db rdl'] }],
  ['leg-curl', 'Lying Leg Curl', 'hamstrings', [], 'machine', 'isolation', [10, 15], 90, { aliases: ['leg curl', 'hamstring curl'] }],
  ['seated-leg-curl', 'Seated Leg Curl', 'hamstrings', [], 'machine', 'isolation', [10, 15], 90, { of: 'leg-curl' }],
  ['nordic-curl', 'Nordic Curl', 'hamstrings', [], 'bodyweight', 'isolation', [4, 10], 120],
  ['standing-calf-raise', 'Standing Calf Raise', 'calves', [], 'machine', 'isolation', [10, 20], 60, { aliases: ['calf raises', 'calf raise'] }],
  ['seated-calf-raise', 'Seated Calf Raise', 'calves', [], 'machine', 'isolation', [10, 20], 60, { of: 'standing-calf-raise' }],
  // Glutes
  ['hip-thrust', 'Hip Thrust', 'glutes', ['hamstrings'], 'barbell', 'hinge', [8, 12], 150, { aliases: ['barbell hip thrust'] }],
  ['glute-bridge', 'Glute Bridge', 'glutes', ['hamstrings'], 'bodyweight', 'hinge', [12, 20], 60, { of: 'hip-thrust' }],
  ['cable-kickback', 'Cable Kickback', 'glutes', [], 'cable', 'isolation', [12, 20], 60],
  ['hip-abduction', 'Hip Abduction Machine', 'glutes', [], 'machine', 'isolation', [12, 20], 60, { aliases: ['abductor machine'] }],
  // Abs
  ['plank', 'Plank', 'abs', [], 'bodyweight', 'core', [1, 1], 60, { time: true }],
  ['cable-crunch', 'Cable Crunch', 'abs', [], 'cable', 'core', [10, 15], 60],
  ['hanging-leg-raise', 'Hanging Leg Raise', 'abs', ['forearms'], 'bodyweight', 'core', [8, 15], 60, { aliases: ['leg raise'] }],
  ['crunch', 'Crunch', 'abs', [], 'bodyweight', 'core', [12, 25], 60, { aliases: ['sit up'] }],
  ['ab-wheel', 'Ab Wheel Rollout', 'abs', [], 'bodyweight', 'core', [6, 15], 60],
  ['russian-twist', 'Russian Twist', 'abs', [], 'bodyweight', 'core', [15, 30], 60],
  // Full body
  ['power-clean', 'Power Clean', 'full_body', ['back', 'quads', 'glutes', 'shoulders'], 'barbell', 'full_body', [2, 5], 180, { aliases: ['clean'] }],
  ['kettlebell-swing', 'Kettlebell Swing', 'full_body', ['glutes', 'hamstrings', 'back'], 'kettlebell', 'full_body', [10, 20], 90, { aliases: ['kb swing'] }],
  ['thruster', 'Thruster', 'full_body', ['quads', 'shoulders', 'triceps'], 'barbell', 'full_body', [6, 12], 150],
  ['burpee', 'Burpee', 'full_body', ['chest', 'quads'], 'bodyweight', 'full_body', [8, 20], 60],
]

export const libraryId = (slug: string) => v5(slug, LIBRARY_NS)

export const LIBRARY: LibraryExercise[] = rows.map(([slug, name, muscle, secondary_muscles, equipment, movement, [rep_min, rep_max], rest_seconds, o]) => ({
  id: libraryId(slug), slug, name, muscle, secondary_muscles, equipment, movement,
  load_convention: o?.load ?? DEFAULT_LOAD[equipment], tracking: o?.time ? 'time' : 'reps', aliases: o?.aliases ?? [],
  variation_of: o?.of ? libraryId(o.of) : null, rep_min, rep_max, rest_seconds,
}))
