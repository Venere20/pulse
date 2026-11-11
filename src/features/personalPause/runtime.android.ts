import { draftStorage } from '../../services/drafts/storage';
import { createPersonalPauseState } from './state';
export const personalPauseState = createPersonalPauseState(draftStorage);
export const personalPauseRuntime = { owner: '', changing: false };
export function personalPauseQuiet() {
  return personalPauseRuntime.changing || personalPauseState.read(personalPauseRuntime.owner);
}
