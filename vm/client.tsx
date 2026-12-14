import {createRoot} from 'react-dom/client';
import Lab from '../app/practice';
import {PublicLeaderboard} from '../app/profiles';
const mount=document.getElementById('root')!;
createRoot(mount).render(mount.dataset.view==='leaderboard'?<PublicLeaderboard/>:<Lab local signed={mount.dataset.signed==='1'} signIn="/login"/>);
