// config/multer-cloudinary.js
'use strict';

const multer = require('multer');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const cloudinary = require('./cloudinary');

const storage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: {
    folder: 'foodprint/qrcodes',          // default folder in Cloudinary
    allowed_formats: ['jpg', 'jpeg', 'png', 'webp', 'svg'],
    transformation: [{ width: 2500, crop: 'limit' }],
    resource_type: 'image',
  },
});

const upload = multer({ storage });

module.exports = upload;
