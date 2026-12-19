import { Oxject } from '@vanilla-bean/components';

const context = new Oxject({});

// What was typed before the search field was there to take it, kept by index.html's first script; asked once
export const takeTypedEarly = () => window.takeTypedEarly?.() ?? '';

export default context;
