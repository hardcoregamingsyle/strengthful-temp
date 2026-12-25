/** The most common fault of a set turned into something to do about it next time. Plain words, never about the body's looks. */
import type { Detector, Exercise } from '../types';

const ADVICE: Record<string, string> = {
  'Step one foot further back': 'Start each rep with one foot a long step behind the other. Keep the feet apart all the way down.',
  'Go lower': 'Go a bit deeper next time. Slow down on the way, and pick an easier version if you cannot get there yet.',
  'Lock your arms out': 'Straighten your arms fully at the top of every rep. Pause there for a moment.',
  'Slow down': 'Take it slower next time: about two seconds down and one second up.',
  'Hips are sagging': 'Keep your hips level. Squeeze your bottom and tighten your tummy before you start.',
  'Hips too high': 'Bring your hips down so you make one straight line from head to heels.',
  'Knees off the floor': 'Keep your knees up so your body makes one line. Pick an easier version if that is too hard for now.',
  'Chest up': 'Keep your chest lifted. Pick a spot on the wall in front of you and keep looking at it.',
  'Keep heels down': 'Press your whole foot into the floor. Push your hips back before you bend your knees.',
  'Knees out': 'Push your knees out so they stay over your toes.',
  'Chin over the bar': 'Pull until your chin clears the bar. If you cannot yet, jump to the top and lower slowly.',
  'Stop swinging': 'Start each rep from a still hang and cross your feet. Squeeze your tummy so you do not swing.',
  'Lift your hips higher': 'Push through your heels until your body is straight from shoulders to knees.',
  'Come up higher': 'Curl up a bit higher and breathe out as you go. Keep your chin off your chest.',
  'Lift your legs higher': 'Raise your legs higher. Bend your knees a little if that helps you get there.',
  'Lower further': 'Lower a little further each time, only as far as you can stay straight.',
  'Rise higher': 'Rise right up onto your toes and hold the top for one second.',
  'Push your hips further back': 'Reach your hips back as if closing a door with them. Keep your back flat.',
  'Straighten your back': 'Keep your back flat and your eyes on the floor a little ahead of you.',
  'Keep your legs longer': 'Keep your knees only slightly bent and move from your hips.',
  'Pull higher': 'Pull the bag right to your belly and hold it there for a moment.',
  'Pull your chest higher': 'Pull until your chest nearly touches the edge. Walk your feet back if it is too hard.',
  'Pull your shoulders down more': 'Start by pulling your shoulders away from your ears, then hold that for a second.',
  'Keep your arms straight': 'Keep your elbows locked and move only your shoulders.',
  'Lift higher': 'Lift your chest and thighs a little higher, but keep your eyes on the floor.',
  'Arms all the way up, feet wide': 'Reach your hands all the way overhead and jump your feet wide on every rep.',
  'Reach higher': 'Slide your arms higher, only as far as your back stays on the wall.',
  'Reach long, arm and leg level': 'Stretch your arm and leg out long until both are level with your back.',
  'Get all the way down': 'Bring your hands to the floor and get your body low before you stand up.',
  'Keep your body straight': 'Keep hips and legs in line with your shoulders. A bent-knee version is a good step on the way.',
  'Keep your legs straight': 'Keep your legs straight. Lift them less high if your knees want to bend.',
  'Straighten your legs': 'Straighten your knees and press your heels back.',
  'Lift your hips': 'Push your hips up until your body is one straight line.',
  'Lift your shoulders': 'Keep your shoulders off the floor. Bend your knees if that is too hard.',
  'Lift your heels': 'Keep your heels just off the floor and press your lower back down.',
  'Come up a little': 'Come up a little, so your thighs are about level with the floor.',
  'Lift your knees, one then the other': 'Bring your knees up one after the other and pick a pace you can keep to the end.',
  'Drive your knees in': 'Bring each knee right in towards your chest and pick a pace you can keep to the end.',
  'Keep your chin tucked': 'Make a small double chin first and keep it while your head is up.',
  'Only your head lifts': 'Keep your shoulders and back where they are. Only your head comes up, and not far.',
  'Hands off your head': 'Rest your hands on your tummy so your neck does the work.',
  'A bit lower': 'Lift less high. Just clear of the floor or cushion is enough.',
};

/** Where one kind of move needs its own words. */
const BY_MOVE: Partial<Record<Detector, Record<string, string>>> = {
  pushup: { 'Go lower': 'Bring your chest closer to the floor. Use a table or your knees if you cannot get there yet.' },
  pike: { 'Go lower': 'Lower until your head nearly touches the floor, just ahead of your hands.' },
  dip: { 'Go lower': 'Lower until your elbows make a right angle, then press up.' },
  squat: { 'Go lower': 'Sit down until your hips reach knee height. A chair behind you helps you find it.' },
  lunge: { 'Go lower': 'Take a longer step and drop your back knee close to the floor.' },
  wallsit: { 'Go lower': 'Slide down until your thighs are about level with the floor.' },
  superman: { 'Lift higher': 'Lift your chest and thighs just clear of the floor and hold them there.' },
};

export function advice(ex: Exercise, fix: string | null | undefined): string | null {
  if (!fix) return null;
  return BY_MOVE[ex.camera?.detector ?? 'squat']?.[fix] ?? ADVICE[fix] ?? `Work on this next time: ${fix.toLowerCase()}.`;
}
