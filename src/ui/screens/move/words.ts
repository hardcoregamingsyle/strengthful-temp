/** How each thing the tracker can notice is said and shown. */
import type { MotionLabel } from '../../../types';

export const NAME: Record<MotionLabel, string> = {
  walk: 'Walking', jog: 'Jogging', run: 'Running', cycle: 'Cycling', hike: 'Hiking', still: 'Standing still',
  vehicle: 'That is a ride, not a walk', shake: 'Nice try. That is shaking', unsure: 'Finding your rhythm',
};

export const isMoving = (l: MotionLabel) => l === 'walk' || l === 'jog' || l === 'run' || l === 'cycle' || l === 'hike';

export const poseFor = (l: MotionLabel) =>
  l === 'walk' || l === 'hike' ? 'walk' as const
    : l === 'jog' || l === 'run' || l === 'cycle' ? 'run' as const
      : l === 'vehicle' || l === 'shake' ? 'rest' as const : 'stand' as const;

/** The statue keeps something like your own beat. */
export const speedFor = (l: MotionLabel, cadence: number) =>
  isMoving(l) && cadence ? Math.max(0.6, Math.min(1.5, cadence / (l === 'walk' || l === 'hike' ? 110 : l === 'cycle' ? 70 : 165))) : 1;
