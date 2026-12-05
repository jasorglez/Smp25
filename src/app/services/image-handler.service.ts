import { inject, Injectable } from '@angular/core';
import { StoragesService } from './storages.service';
import { ICellRendererParams } from 'ag-grid-enterprise';
import { alerts } from 'app/helpers/alerts';

@Injectable({
  providedIn: 'root'
})
export class ImageHandlerService {

  private storagesService = inject(StoragesService);

  // Guardar imagen
  imageCellRenderer(params: ICellRendererParams) {
    const cellContainer = document.createElement('div');
    cellContainer.style.width = '100%';
    cellContainer.style.height = '100%';
    cellContainer.style.display = 'flex';
    cellContainer.style.alignItems = 'center';
    cellContainer.style.justifyContent = 'center';
    cellContainer.style.cursor = 'pointer';

    const img = document.createElement('img');
    img.src = params.value || './assets/img/default.png';
    img.style.maxWidth = '100%';
    img.style.maxHeight = '100%';
    img.style.objectFit = 'contain';

    cellContainer.addEventListener('dblclick', () => {
      if (params.colDef.cellRendererParams && params.colDef.cellRendererParams.clicked) {
        params.colDef.cellRendererParams.clicked(params);
      }
    });

    cellContainer.appendChild(img);
    return cellContainer;
  }

  onImageCellClicked(params: ICellRendererParams) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg, image/png, image/webp,.jpg,.jpeg,.png,.webp';
    input.onchange = (event: any) => this.uploadImage(event, params);
    input.click();
  }

  async uploadImage(event: any, params: ICellRendererParams) {
    const file = event.target.files[0];
    if (!file) return;
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    const allowedExtensions = ['jpg', 'jpeg', 'png', 'webp'];
    if (!allowedTypes.includes(file.type) && !allowedExtensions.includes(extension)) {
      alerts.basicAlert('Subir imagen', 'Selecciona una imagen JPG, PNG o WEBP.', 'error');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      alerts.basicAlert('Subir imagen', 'La imagen supera el límite de 10 MB.', 'error');
      return;
    }

    const field = params.colDef.cellRendererParams?.field as string;
    try {
      const imageProfile = params.colDef.cellRendererParams?.imageProfile;
      const imageToUpload = imageProfile === 'rootLogo' ? await this.prepareRootImage(file) : file;
      const url = await this.uploadFileToFirebase(imageToUpload, 'images/products');
      params.node.setDataValue(field, url);
      if (params.data) {
        params.data.__modified = true;
        params.data.__modifiedFields = {
          ...(params.data.__modifiedFields ?? {}),
          [field]: true,
        };
      }
      alerts.basicAlert('Subir imagen', 'Imagen subida exitosamente.', 'success');
    } catch (error: any) {
      console.error('Error uploading product image', error);
      const msg = error?.code || error?.message || 'No se pudo completar la carga a Firebase.';
      alerts.basicAlert('Subir imagen', `Error: ${msg}`, 'error');
    } finally {
      event.target.value = '';
    }
  }

  /** Reduce el tamaño del logotipo y recorta márgenes blancos de Foto Root. */
  private async prepareRootImage(file: File): Promise<File> {
    const image = await createImageBitmap(file);
    const maxDimension = 1600;
    const scale = Math.min(1, maxDimension / Math.max(image.width, image.height));
    const sourceCanvas = document.createElement('canvas');
    sourceCanvas.width = Math.max(1, Math.round(image.width * scale));
    sourceCanvas.height = Math.max(1, Math.round(image.height * scale));

    const sourceContext = sourceCanvas.getContext('2d', { willReadFrequently: true });
    if (!sourceContext) {
      image.close();
      throw new Error('No se pudo preparar la imagen en este navegador.');
    }

    sourceContext.drawImage(image, 0, 0, sourceCanvas.width, sourceCanvas.height);
    image.close();

    const { data, width, height } = sourceContext.getImageData(0, 0, sourceCanvas.width, sourceCanvas.height);
    let left = width;
    let top = height;
    let right = -1;
    let bottom = -1;

    // Considera contenido lo que no sea transparente ni blanco casi puro.
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const index = (y * width + x) * 4;
        const alpha = data[index + 3];
        const red = data[index];
        const green = data[index + 1];
        const blue = data[index + 2];
        const nearWhite = red >= 238 && green >= 238 && blue >= 238;
        if (alpha <= 16 || nearWhite) continue;

        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
    }

    // Si toda la imagen es blanca o transparente, conserva el encuadre original.
    if (right < left || bottom < top) {
      left = 0;
      top = 0;
      right = width - 1;
      bottom = height - 1;
    }

    const padding = Math.max(8, Math.round(Math.max(width, height) * 0.025));
    left = Math.max(0, left - padding);
    top = Math.max(0, top - padding);
    right = Math.min(width - 1, right + padding);
    bottom = Math.min(height - 1, bottom + padding);

    const outputCanvas = document.createElement('canvas');
    outputCanvas.width = right - left + 1;
    outputCanvas.height = bottom - top + 1;
    const outputContext = outputCanvas.getContext('2d');
    if (!outputContext) throw new Error('No se pudo crear la imagen recortada.');
    outputContext.drawImage(
      sourceCanvas,
      left, top, outputCanvas.width, outputCanvas.height,
      0, 0, outputCanvas.width, outputCanvas.height
    );

    const blob = await new Promise<Blob>((resolve, reject) => {
      outputCanvas.toBlob(
        result => result ? resolve(result) : reject(new Error('No se pudo procesar la imagen.')),
        file.type,
        0.9
      );
    });

    const outputType = blob.type || file.type;
    const extension = outputType === 'image/png' ? '.png' : outputType === 'image/webp' ? '.webp' : '.jpg';
    const outputName = outputType === file.type
      ? file.name
      : `${file.name.replace(/\.[^.]+$/, '')}${extension}`;
    return new File([blob], outputName, { type: outputType, lastModified: Date.now() });
  }


  // NUEVO MÉTODO para subir videos a Firebase
  uploadFileToFirebase(file: File, folder: string = 'videos'): Promise<string> {
    return new Promise((resolve, reject) => {
      // Mantener corto el nombre del objeto: las URLs de descarga también se
      // guardan en columnas varchar(320) de la bitácora. El nombre original
      // de fotos y videos de teléfonos puede ser muy largo.
      const extension = file.name.match(/\.[a-z0-9]{1,10}$/i)?.[0]?.toLowerCase() ?? '';
      const uniqueName = typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const path = `${folder}/${uniqueName}${extension}`;
      
      this.storagesService.uploadFile(file, path)
        .then(url => {
          resolve(url);
        })
        .catch(error => {
          console.error("Error uploading file to Firebase", error);
          reject(error);
        });
    });
  }

  // NUEVO MÉTODO para manejar videos en el grid
  onVideoCellClicked(params: ICellRendererParams) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'video/*';
    input.onchange = (event: any) => this.uploadVideo(event, params);
    input.click();
  }

// MÉTODO CORREGIDO para subir videos
uploadVideo(event: any, params: any) {
  const file = event.target.files[0];
  if (!file) return;

  // Validar que sea un archivo de video
  if (!file.type.startsWith('video/')) {
    alerts.basicAlert('Subir video', 'Solo se permiten archivos de video.', 'error');
    return;
  }

  // Validar tamaño del archivo (máximo 100MB)
  const maxSize = 100 * 1024 * 1024;
  if (file.size > maxSize) {
    alerts.basicAlert('Subir video', 'El archivo es demasiado grande. Tamaño máximo: 100MB', 'error');
    return;
  }

  const path = `videos/${this.storagesService.generateRandom()}${file.name}`;

  this.storagesService.uploadFile(file, path)
    .then(url => {
      // Actualizar directamente los datos en lugar de usar setDataValue
      params.data.imageUrl = url;
      
      // Marcar como modificado para que se guarde
      params.data.__modified = true;
      
      // Refrescar la celda para mostrar el cambio
      if (params.node && params.node.gridApi) {
        params.node.gridApi.refreshCells({ rowNodes: [params.node] });
      }
      
      alerts.basicAlert('Subir video', 'Video subido exitosamente.', 'success');
    })
    .catch(error => {
      console.error("Error uploading video", error);
      alerts.basicAlert('Subir video', 'Error al subir el video. Por favor, intente nuevamente.', 'error');
    });
}
}
