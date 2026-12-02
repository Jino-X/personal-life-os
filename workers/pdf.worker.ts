/// <reference lib="webworker" />
/**
 * pdf.js parsing worker. Importing the bundled worker module registers its
 * message handlers on this worker's global scope; the page passes this
 * Worker to pdf.js through GlobalWorkerOptions.workerPort.
 */
import "pdfjs-dist/build/pdf.worker.min.mjs";
