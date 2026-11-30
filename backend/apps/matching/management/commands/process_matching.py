"""Process the matching queue (or rebuild everything). Safe to run from a scheduler."""
import time

from django.core.management.base import BaseCommand

from apps.matching import engine
from apps.matching.models import MatchingTask, MatchResult


class Command(BaseCommand):
    help = "Processa a fila de recomendações. Use --rebuild para recalcular tudo e --watch para rodar continuamente."

    def add_arguments(self, parser):
        parser.add_argument("--rebuild", action="store_true", help="Enfileira todos os candidatos ativos antes de processar.")
        parser.add_argument("--watch", action="store_true", help="Continua verificando a fila a cada 30 segundos.")

    def handle(self, *args, rebuild=False, watch=False, **options):
        if rebuild:
            jobs, candidates = engine.rebuild_all()
            self.stdout.write(f"Enfileirados {candidates} candidatos ({jobs} vagas publicadas).")
        while True:
            pending = MatchingTask.objects.count()
            start = time.perf_counter()
            done = engine.process_queue()
            if done:
                self.stdout.write(self.style.SUCCESS(
                    f"{done} tarefa(s) processada(s) em {time.perf_counter() - start:.1f}s (de {pending} pendentes). "
                    f"Resultados armazenados: {MatchResult.objects.count()}."))
            if not watch:
                break
            time.sleep(30)
