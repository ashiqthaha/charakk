import {createRoot} from 'react-dom/client';
import Lab from '../app/practice';
import {PublicLeaderboard} from '../app/profiles';
const mount=document.getElementById('root')!;
createRoot(mount).render(mount.dataset.view==='leaderboard'?<PublicLeaderboard/>:<Lab local history={mount.dataset.history==='1'} iex={mount.dataset.iex==='1'} historicalChart={mount.dataset.historicalChart==='1'} signed={mount.dataset.signed==='1'} signIn="/login"/>);
