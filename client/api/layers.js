import { GET } from '@vanilla-bean/components';

// The files the profile's categories can live in: its own (id '') first, then each shared layer it lists
export const getLayers = async () => GET('/layers', { cacheId: 'layers' });
