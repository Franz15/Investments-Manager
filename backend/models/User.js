import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    avatar: {
      type: String,
      default: '👤',
    },
    color: {
      type: String,
      default: '#3b82f6',
      match: /^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})$/,
    },
    language: {
      type: String,
      default: 'es',
      enum: ['es', 'cat'],
    },
    uiStyle: {
      type: String,
      default: 'ios-studio',
      enum: ['ios-studio', 'signal', 'monocle', 'classic'],
    },
    password: {
      type: String,
      required: true,
      select: false, // No incluir por defecto en las consultas
    },
    // Rol básico para control de acceso
    role: {
      type: String,
      enum: ['admin', 'user'],
      default: 'user',
    },
    // Última fecha de inicio de sesión
    lastLogin: {
      type: Date,
      default: null,
    },
    // Módulos del hub a los que entra. Los admin entran a todos.
    modules: {
      type: [String],
      enum: ['finances', 'conga'],
      default: ['finances'],
    },
    // Permisos específicos por funcionalidad
    permissions: {
      portfolioBuilder: {
        type: Boolean,
        default: false,
      },
      canAccessFinances: {
        type: Boolean,
        default: true,
      },
      canAccessBusinesses: {
        type: Boolean,
        default: true,
      },
      canChangePassword: {
        type: Boolean,
        default: true,
      },
    },
  },
  {
    timestamps: true,
  }
);

export default mongoose.model('User', userSchema);
