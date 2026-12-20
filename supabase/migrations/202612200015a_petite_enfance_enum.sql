-- À exécuter SEUL, avant la suivante (une valeur d'énumération ne peut pas être utilisée dans la même transaction).
alter type cycle_code add value if not exists 'PETITE_ENFANCE';
