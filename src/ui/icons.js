const paths={
 date:'M3 5H21V21H3ZM7 3V7M17 3V7M3 10H21',
 read:'M12 6C10 4.5 7 4 3 4V18C7 18 10 18.5 12 20C14 18.5 17 18 21 18V4C17 4 14 4.5 12 6ZM12 6V20',
 grid:'M4 4H10V10H4ZM14 4H20V10H14ZM4 14H10V20H4ZM14 14H20V20H14Z',
 enlarge:'M3 9V3H9M15 3H21V9M3 15V21H9M15 21H21V15',
 image:'M3 5H21V19H3ZM3 16L8 11L12 15L15 12L21 17M15 8.5H15.01'
}
export const icon=k=>`<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="${paths[k]}"/></svg>`
