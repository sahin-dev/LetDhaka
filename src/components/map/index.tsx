"use client";

import dynamic from "next/dynamic";

const Loading = () => <div className="h-full w-full animate-pulse bg-ink-100" />;

// Leaflet touches `window`, so the map only renders in the browser.
export const ListingsMap = dynamic(() => import("./listings-map-inner").then((m) => m.ListingsMapInner), { ssr: false, loading: Loading });
export const AreaMap = dynamic(() => import("./listings-map-inner").then((m) => m.AreaMapInner), { ssr: false, loading: Loading });
export const PinPicker = dynamic(() => import("./listings-map-inner").then((m) => m.PinPickerInner), { ssr: false, loading: Loading });
export type { MapPoint, MapRadius } from "./listings-map-inner";
