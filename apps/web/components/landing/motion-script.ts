export const MOTION_KEY = "beacon-motion";

/** Runs before the first paint, so a page with animations off never shows
 *  them, or jumps in height, while the script loads. */
export const motionScript = `try{if(localStorage.getItem("${MOTION_KEY}")==="off"||matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.dataset.motion="off"}catch(e){}`;
