export function profileFields(data:unknown){
 if(!data||typeof data!=='object')throw Error('Invalid profile.');
 const input=data as Record<string,unknown>;
 if(typeof input.displayName!=='string'||typeof input.visible!=='boolean')throw Error('Enter a display name and select your visibility.');
 const displayName=input.displayName.normalize('NFKC').trim().replace(/ +/gu,' ');
 const length=[...displayName].length;
 if(displayName&& (length<3||length>24||!/^\p{L}[\p{L}\p{M}\p{N} _-]*$/u.test(displayName)))throw Error('Use 3–24 characters, starting with a letter. Letters, numbers, spaces, underscores and hyphens are allowed.');
 if(input.visible&&!displayName)throw Error('Choose a display name before joining the leaderboard.');
 return {displayName,key:displayName?displayName.toLowerCase():null,visible:input.visible};
}
export const worldRanking=`
WITH ranked AS (
 SELECT owner, display_name AS displayName, mastered, first_pass AS firstPass,
  RANK() OVER (ORDER BY mastered DESC, first_pass DESC) AS rank
 FROM player_profile WHERE visible=1 AND mastered>0
)
`;
