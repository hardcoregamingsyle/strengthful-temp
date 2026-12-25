import type { ScienceCard } from '../types';
import { HABIT_CARDS } from './science-habit';
import { TRAINING_CARDS } from './science-training';

export const SCIENCE: ScienceCard[] = [...HABIT_CARDS, ...TRAINING_CARDS];
