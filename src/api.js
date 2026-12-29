// What the light entry and the heavy view share. No three.js here: it is loaded on every page.
import { readHome } from './logic.js';

export const API = '/api/floor_plan_3d/';
export const spanish = hass => (hass?.locale?.language ?? hass?.language ?? navigator.language).startsWith('es');

export const loadHome = async hass => {
  const r = await hass.fetchWithAuth(API + 'home.json');
  if (!r.ok) throw new Error(`home.json: ${r.status}`);
  return readHome(await r.json());
};

export function checkConfig(config) {
  if (config.entities !== undefined && (typeof config.entities !== 'object' || Array.isArray(config.entities) || !config.entities)) throw new Error('"entities" must be a map of points and entities');
}

export const cardSize = config => Math.ceil(((Number(config?.height) || 420) + (config?.title ? 48 : 0)) / 50);
