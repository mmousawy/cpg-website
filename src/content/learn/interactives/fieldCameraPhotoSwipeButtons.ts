/**
 * Material Symbols (Google Icons) paths — 24px, viewBox 0 -960 960 960.
 * @see https://fonts.google.com/icons
 */

/** `download` */
const MATERIAL_DOWNLOAD_PATH =
  'M480-320 280-520l56-58 104 104v-326h80v326l104-104 56 58-200 200ZM240-160q-33 0-56.5-23.5T160-240v-120h80v120h480v-120h80v120q0 33-23.5 56.5T720-160H240Z';

/** `folder_zip` — batch / download all */
const MATERIAL_FOLDER_ZIP_PATH =
  'M640-480v-80h80v80h-80Zm0 80h-80v-80h80v80Zm0 80v-80h80v80h-80ZM447-640l-80-80H160v480h400v-80h80v80h160v-400H640v80h-80v-80H447ZM160-160q-33 0-56.5-23.5T80-240v-480q0-33 23.5-56.5T160-800h240l80 80h320q33 0 56.5 23.5T880-640v400q0 33-23.5 56.5T800-160H160Zm0-80v-480 480Z';

export const FIELD_CAMERA_PSWP_ACTION_CLASS = 'pswp__button--field-camera-action';

function materialSymbolIcon(pathD: string): string {
  return [
    '<span class="pswp__field-camera-action__icon" aria-hidden="true">',
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960" fill="currentColor">',
    `<path d="${pathD}"/>`,
    '</svg>',
    '</span>',
  ].join('');
}

export function fieldCameraPhotoSwipeActionHtml(
  label: string,
  pathD: string,
): string {
  return [
    '<span class="pswp__field-camera-action">',
    materialSymbolIcon(pathD),
    `<span class="pswp__field-camera-action__label">${label}</span>`,
    '</span>',
  ].join('');
}

export const FIELD_CAMERA_PSWP_DOWNLOAD_HTML = fieldCameraPhotoSwipeActionHtml(
  'Download',
  MATERIAL_DOWNLOAD_PATH,
);

export const FIELD_CAMERA_PSWP_DOWNLOAD_ALL_HTML = fieldCameraPhotoSwipeActionHtml(
  'Download all',
  MATERIAL_FOLDER_ZIP_PATH,
);
