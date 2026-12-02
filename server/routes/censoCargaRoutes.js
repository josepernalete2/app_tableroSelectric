import express from 'express';
import { verificarToken, requireRoles } from '../middleware/authMiddleware.js';
import {
  listarCatalogoController,
  crearCatalogoArtefactoController,
  actualizarCatalogoArtefactoController,
  eliminarCatalogoArtefactoController,
  listarCensosPorProyectoController,
  crearCensoCargaController,
  actualizarCensoCargaController,
  eliminarCensoCargaController
} from '../controllers/censoCargaController.js';

const router = express.Router();

// Catálogo maestro de artefactos
router.get('/catalogo', verificarToken, requireRoles('ADMIN', 'INSPECTOR', 'WORKER', 'CLIENT'), listarCatalogoController);
router.post('/catalogo', verificarToken, requireRoles('ADMIN', 'INSPECTOR', 'WORKER'), crearCatalogoArtefactoController);
router.put('/catalogo/:id', verificarToken, requireRoles('ADMIN', 'INSPECTOR', 'WORKER'), actualizarCatalogoArtefactoController);
router.delete('/catalogo/:id', verificarToken, requireRoles('ADMIN', 'INSPECTOR', 'WORKER'), eliminarCatalogoArtefactoController);

// Censos de carga por proyecto
router.get('/proyecto/:proyectoId', verificarToken, requireRoles('ADMIN', 'INSPECTOR', 'WORKER', 'CLIENT'), listarCensosPorProyectoController);
router.post('/', verificarToken, requireRoles('ADMIN', 'INSPECTOR', 'WORKER'), crearCensoCargaController);
router.put('/:id', verificarToken, requireRoles('ADMIN', 'INSPECTOR', 'WORKER'), actualizarCensoCargaController);
router.delete('/:id', verificarToken, requireRoles('ADMIN', 'INSPECTOR', 'WORKER'), eliminarCensoCargaController);

export default router;
