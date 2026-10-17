// Off the main thread (v4 bug B6): the car's feature edges and silhouette data, from plain typed arrays.
import { computeCar, transferables } from './carGeometry.js';

self.onmessage = (e) => {
  const { id, jobs } = e.data;
  const r = computeCar(jobs);
  self.postMessage({ id, r }, transferables(r));
};
