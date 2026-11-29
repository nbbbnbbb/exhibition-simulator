import { readInvitation } from './artworkIntake.js';

const invitation = readInvitation(window.location.hash);
if (invitation === null) {
  import('./main.jsx');
} else {
  import('./ArtworkSubmissionPage.jsx').then(({ openSubmissionPage }) =>
    openSubmissionPage(invitation),
  );
}
