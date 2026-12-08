export class PhotoboothState {
  constructor() {
    this.currentStep = 0;
    this.stream = null;
    this.currentDeviceId = null;
    this.currentFacingMode = "user";
    this.availableDevices = [];
    this.cameraSource = "device";
    this.remoteCaptureQuality = "high";
    this.selectedLayout = null;
    this.customTemplate = null;
    this.photoSlots = [];
    this.maxPhotos = 4;
    this.capturedPhotos = [];
    this.movingPhotoEnabled = false;
    this.movingPhotoClip = null;
    this.currentPhotoIndex = 0;
    this.isCapturing = false;
    this.currentFilter = "none";
    this.photoText = "";
    this.textSize = 40;
    this.textColor = "white";
    this.templateLineColor = "#E11D48";
    this.templateLineWidth = 20;
  }

  allPhotosCaptured() {
    return this.capturedPhotos.length === this.maxPhotos && this.capturedPhotos.every(Boolean);
  }
}
